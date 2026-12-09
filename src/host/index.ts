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

  ctx.effect(() => {
    registerIpcRoutes(ctx, store, policy)
    registerPromptBrainTools(ctx, store)
    registerSubagentLifecycle(ctx, store, policy)
    ctx.logger?.info?.(
      `prompt-brain: library ready at ${path} (schema v${database.version})`,
    )
    return () => {
      database.close()
    }
  }, 'prompt-brain: lifetime')

  // The projection tells the browser when the context was folded. The plugin
  // works without it — the browser then asks the host per turn instead — so a
  // failure here must not take the plugin down.
  try {
    await registerContextProjection(ctx)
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
export { buildPromptBlock, buildReanchorNote, hasBlock } from '../shared/protocol'
export type { Prompt, Binding, AuditEntry, InjectMode, PromptScope, PromptStatus } from './store'
export { API_BASE, INJECT_MODES, DEFAULT_MAIN_MODE } from '../shared/protocol'
export { decideInjection, needsInjectionNow } from '../shared/injection'
export type { DraftState, InjectionContext, InjectionDecision } from '../shared/injection'
export { CONTEXT_PROJECTION_KEY } from '../shared/projections'
export type { PromptBrainContext } from '../shared/projections'
