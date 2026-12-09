/**
 * Host half of the prompt brain.
 *
 * It owns three things:
 *
 * 1. the SQLite library (prompts, bindings, audit, FTS5 index);
 * 2. the IPC bridge the sidebar panel talks to;
 * 3. the two injection paths — the visible per-turn block in the main session
 *    composer (handled by the client half) and the lifecycle injection for
 *    subagents (handled here).
 *
 * The host half imports nothing but Node builtins at runtime: a plugin that is
 * installed in a profile cannot resolve `@deepseek-ai/*` packages, so every
 * such import is a type-only import that the bundler erases.
 */
import type { Context } from '@deepseek-ai/cordis'
import { openDatabase } from './db'
import { InjectionPolicy } from './policy'
import { registerContextProjection } from './projection'
import { registerIpcRoutes } from './ipc'
import { databasePath } from './paths'
import { PromptStore } from './store'
import { registerSubagentLifecycle } from './subagent'
import { registerPromptBrainTools } from './tools'

/** Plugin identity inside the harness. */
export const name = 'dsh-prompt-brain'

/**
 * Host services this plugin needs.
 *
 * `sessionProjections` is the registry the context projection is registered
 * with. It has to be named here: cordis refuses a direct read of a service
 * that is not injected into the plugin's context.
 */
export const inject = ['connection', 'tools', 'sessionProjections']

/**
 * Configuration of the plugin.
 *
 * The values are read from the plugin's own configuration block; every field is
 * optional so the plugin works with an empty configuration.
 */
export interface Config {
  /** Override for `$DSH_HOME`; the database lives under `<home>/storages/prompt-brain`. */
  home?: string
  /** Override for the SQLite file path. */
  databasePath?: string
  /**
   * Turn the plugin off without removing it.
   *
   * With `enabled: false` the plugin registers nothing at all: no routes, no
   * tools, no lifecycle listeners, no database. It is the switch to reach for
   * when the plugin has to be ruled out as the cause of a host problem.
   */
  enabled?: boolean
}

/**
 * Log a warning without ever letting the logger take the plugin down.
 *
 * Unloading is the one moment where the harness is already tearing things
 * apart, so a logger that throws must not stop the cleanup.
 */
function warn(ctx: Context, message: string, detail?: string): void {
  try {
    if (detail === undefined) ctx.logger?.warn?.(`prompt-brain: ${message}`)
    else ctx.logger?.warn?.(`prompt-brain: ${message}`, detail)
  } catch {
    // A logger that throws is not worth a second failure.
  }
}

/**
 * Resolve the database path from the configuration.
 */
export function resolveDatabasePath(config: Config | undefined): string {
  const source = config ?? {}
  if (typeof source.databasePath === 'string' && source.databasePath.trim()) {
    return source.databasePath
  }
  return databasePath(source.home)
}

/**
 * Install the plugin.
 *
 * The database is opened once, inside the plugin effect, so that unloading the
 * plugin closes the handle and leaves the file consistent.
 */
export async function apply(ctx: Context, config?: Config): Promise<void> {
  if (config?.enabled === false) {
    ctx.logger?.info?.('prompt-brain: disabled by configuration')
    return
  }
  const path = resolveDatabasePath(config)
  const database = openDatabase({
    path,
    logger: {
      warn: (message: string) => {
        ctx.logger?.warn?.(`prompt-brain: ${message}`)
      },
    },
  })
  const store = new PromptStore(database.db)
  const policy = new InjectionPolicy()

  // Registrations that the plugin does not own.
  //
  // The IPC routes, the lifecycle listeners and the store belong to this
  // plugin's own context, so cordis disposes them when the plugin unloads.
  // The tool registry and the session-projection registry do not: they are
  // services of their own, and a registration made through them is an effect
  // of *their* context. Their disposers are collected here and called by
  // hand, otherwise the tools and the projection would survive the plugin
  // and stay in every request's schema.
  const disposers: (() => void | Promise<void>)[] = []
  let unloaded = false

  ctx.effect(() => {
    try {
      registerIpcRoutes(ctx, store, policy)
      disposers.push(registerPromptBrainTools(ctx, store))
      registerSubagentLifecycle(ctx, store, policy)
    } catch (error) {
      // A registration that failed must not leave the database open: the
      // effect never finishes, so its disposer is never installed.
      database.close()
      throw error
    }
    ctx.logger?.info?.(
      `prompt-brain: library ready at ${path} (schema v${database.version})`,
    )
    return async () => {
      unloaded = true
      for (const dispose of disposers.splice(0).reverse()) {
        try {
          await dispose()
        } catch (error) {
          warn(
            ctx,
            'a registration could not be released (%s)',
            (error as Error)?.message ?? String(error),
          )
        }
      }
      database.close()
    }
  }, 'prompt-brain: lifetime')

  // The projection tells the browser when the context was folded. The plugin
  // works without it — the browser then asks the host per turn instead — so a
  // failure here must not take the plugin down.
  try {
    const disposeProjection = await registerContextProjection(ctx)
    if (unloaded) {
      // The plugin was unloaded while the projection was being registered:
      // release it right away instead of leaking it.
      void disposeProjection()
    } else {
      disposers.push(disposeProjection)
    }
  } catch (error) {
    ctx.logger?.warn?.(
      'prompt-brain: the context projection is unavailable (%s); the browser will ask per turn',
      (error as Error)?.message ?? String(error),
    )
  }
}

export { PromptStore } from './store'
export { InjectionPolicy, needsInjectionFor } from './policy'
export { openDatabase } from './db'
export { registerIpcRoutes } from './ipc'
export { registerPromptBrainTools } from './tools'
export { registerSubagentLifecycle } from './subagent'
export { registerContextProjection } from './projection'
export { buildPromptBlock, buildReanchorNote, hasBlock } from '../shared/protocol'
export type { Prompt, Binding, AuditEntry, InjectMode, PromptScope, PromptStatus } from './store'
export { API_BASE, INJECT_MODES, DEFAULT_MAIN_MODE } from '../shared/protocol'
export { decideInjection, needsInjectionNow } from '../shared/injection'
export type { DraftState, InjectionContext, InjectionDecision } from '../shared/injection'
export { CONTEXT_PROJECTION_KEY } from '../shared/projections'
export type { PromptBrainContext } from '../shared/projections'
