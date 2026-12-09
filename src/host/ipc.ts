/**
 * Host IPC bridge.
 *
 * The browser half never touches the SQLite file: it talks to these exact
 * Fetch routes under `/api/dsh-prompt-brain/*`, which the Connection service
 * mounts on the shared `/api` channel.
 */
import type { Context } from '@deepseek-ai/cordis'
// Loads the `ctx.connection` declaration of the host connection service.
import type { HostConnectionHandle } from '@deepseek-ai/dsh-client-connection'
import { API_BASE, DEFAULT_MAIN_MODE, INJECT_MODES } from '../shared/protocol'
import type { PromptStore, PromptScope, PromptStatus, InjectMode } from './store'
import type { InjectionPolicy } from './policy'

/** A route handler that receives the decoded JSON body. */
type RouteHandler<TBody = unknown> = (
  body: TBody,
  request: Request,
) => Promise<unknown> | unknown

/** Error carrying an HTTP status and a stable machine code. */
class RouteError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'RouteError'
  }
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function okEnvelope(value: unknown): Response {
  return jsonResponse({ ok: true, value })
}

function errorEnvelope(error: unknown): Response {
  if (error instanceof RouteError) {
    return jsonResponse(
      { ok: false, error: { code: error.code, message: error.message } },
      error.status,
    )
  }
  const message = error instanceof Error ? error.message : String(error)
  return jsonResponse(
    { ok: false, error: { code: 'prompt-brain/internal', message } },
    500,
  )
}

/**
 * Read and validate the JSON body of a request.
 */
async function readBody<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T
  } catch {
    throw new RouteError(400, 'prompt-brain/bad-json', 'request body is not valid JSON')
  }
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new RouteError(400, 'prompt-brain/bad-request', `${field} must be a non-empty string`)
  }
  return value
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string')
}

function asScope(value: unknown, fallback: PromptScope = 'main'): PromptScope {
  return value === 'main' || value === 'subagent' ? value : fallback
}

function asStatus(value: unknown, fallback: PromptStatus = 'active'): PromptStatus {
  return value === 'active' || value === 'paused' || value === 'archived' ? value : fallback
}

function asInjectMode(
  value: unknown,
  fallback: InjectMode = DEFAULT_MAIN_MODE,
): InjectMode {
  // Every known mode, from the one shared list. A mode that is not on the
  // list would silently become the default.
  if (typeof value === 'string' && (INJECT_MODES as readonly string[]).includes(value)) {
    return value as InjectMode
  }
  return fallback
}

/**
 * Register one exact Fetch route under the plugin's API prefix.
 */
function registerRoute(
  ctx: Context,
  name: string,
  route: string,
  handler: RouteHandler,
): void {
  ctx.effect(() => {
    const connection = ctx.connection as HostConnectionHandle
    const dispose = connection.fetch.register({
      path: `${API_BASE}/${route}`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request: Request) => {
        try {
          const body = await readBody<unknown>(request)
          const value = await handler(body, request)
          return okEnvelope(value)
        } catch (error) {
          return errorEnvelope(error)
        }
      },
    })
    return () => {
      void dispose()
    }
  }, `prompt-brain: ${name}`)
}

/**
 * Install every IPC route for the prompt brain.
 */
export function registerIpcRoutes(
  ctx: Context,
  store: PromptStore,
  policy: InjectionPolicy,
): void {
  registerRoute(ctx, 'list-prompts', 'list-prompts', (body) => {
    const input = (body ?? {}) as Record<string, unknown>
    const prompts = store.listPrompts({
      scope: input.scope ? asScope(input.scope) : undefined,
      status: input.status ? asStatus(input.status) : undefined,
      includeArchived: input.includeArchived === true,
      includePaused: input.includePaused !== false,
      query: optionalString(input.query),
      tag: optionalString(input.tag),
      limit: typeof input.limit === 'number' ? input.limit : undefined,
    })
    return {
      prompts: prompts.map((prompt) => ({
        ...prompt,
        bindings: store.listBindings({ promptId: prompt.id }),
      })),
    }
  })

  registerRoute(ctx, 'get-prompt', 'get-prompt', (body) => {
    const input = (body ?? {}) as Record<string, unknown>
    const id = requireString(input.id, 'id')
    const prompt = store.getPrompt(id)
    if (!prompt) throw new RouteError(404, 'prompt-brain/not-found', `prompt ${id} not found`)
    return {
      prompt: { ...prompt, bindings: store.listBindings({ promptId: id }) },
    }
  })

  registerRoute(ctx, 'create-prompt', 'create-prompt', (body) => {
    const input = (body ?? {}) as Record<string, unknown>
    const scope = asScope(input.scope)
    const prompt = store.createPrompt({
      title: requireString(input.title, 'title'),
      content: optionalString(input.content) ?? '',
      tags: stringArray(input.tags),
      scope,
      status: asStatus(input.status),
      injectMode: asInjectMode(
        input.injectMode,
        scope === 'subagent' ? 'subagent_lifecycle' : DEFAULT_MAIN_MODE,
      ),
    })
    return { prompt: { ...prompt, bindings: [] } }
  })

  registerRoute(ctx, 'update-prompt', 'update-prompt', (body) => {
    const input = (body ?? {}) as Record<string, unknown>
    const id = requireString(input.id, 'id')
    const patch: Record<string, unknown> = {}
    if (typeof input.title === 'string') patch.title = input.title
    if (typeof input.content === 'string') patch.content = input.content
    if (Array.isArray(input.tags)) patch.tags = stringArray(input.tags)
    if (typeof input.status === 'string') patch.status = asStatus(input.status)
    if (typeof input.scope === 'string') patch.scope = asScope(input.scope)
    if (typeof input.injectMode === 'string') patch.injectMode = asInjectMode(input.injectMode)

    const prompt = store.updatePrompt(id, patch)
    if (!prompt) throw new RouteError(404, 'prompt-brain/not-found', `prompt ${id} not found`)
    return { prompt: { ...prompt, bindings: store.listBindings({ promptId: id }) } }
  })

  registerRoute(ctx, 'delete-prompt', 'delete-prompt', (body) => {
    const input = (body ?? {}) as Record<string, unknown>
    const id = requireString(input.id, 'id')
    const deleted = store.deletePrompt(id)
    if (!deleted) throw new RouteError(404, 'prompt-brain/not-found', `prompt ${id} not found`)
    return { deleted: true }
  })

  registerRoute(ctx, 'set-prompt-status', 'set-prompt-status', (body) => {
    const input = (body ?? {}) as Record<string, unknown>
    const id = requireString(input.id, 'id')
    const status = asStatus(input.status)
    const prompt = store.setPromptStatus(id, status, {
      actor: optionalString(input.actor) ?? 'user',
      reason: optionalString(input.reason),
    })
    if (!prompt) throw new RouteError(404, 'prompt-brain/not-found', `prompt ${id} not found`)
    return { prompt: { ...prompt, bindings: store.listBindings({ promptId: id }) } }
  })

  registerRoute(ctx, 'create-binding', 'create-binding', (body) => {
    const input = (body ?? {}) as Record<string, unknown>
    const scope = asScope(input.scope)
    const binding = store.createBinding({
      promptId: requireString(input.promptId, 'promptId'),
      sessionId: requireString(input.sessionId, 'sessionId'),
      scope,
      injectMode: asInjectMode(
        input.injectMode,
        scope === 'subagent' ? 'subagent_lifecycle' : DEFAULT_MAIN_MODE,
      ),
      actor: optionalString(input.actor) ?? 'user',
    })
    return { binding }
  })

  registerRoute(ctx, 'remove-binding', 'remove-binding', (body) => {
    const input = (body ?? {}) as Record<string, unknown>
    const removed = store.removeBinding(
      {
        promptId: requireString(input.promptId, 'promptId'),
        sessionId: requireString(input.sessionId, 'sessionId'),
        scope: input.scope ? asScope(input.scope) : undefined,
      },
      {
        actor: optionalString(input.actor) ?? 'user',
        deactivate: input.deactivate === true,
        reason: optionalString(input.reason),
      },
    )
    return { removed }
  })

  registerRoute(ctx, 'remove-bindings', 'remove-bindings', (body) => {
    const input = (body ?? {}) as Record<string, unknown>
    const removed = store.removeBindings(
      {
        promptId: requireString(input.promptId, 'promptId'),
        sessionIds: stringArray(input.sessionIds),
        scope: input.scope ? asScope(input.scope) : undefined,
      },
      {
        actor: optionalString(input.actor) ?? 'user',
        reason: optionalString(input.reason),
      },
    )
    return { removed }
  })

  registerRoute(ctx, 'set-bindings-active', 'set-bindings-active', (body) => {
    const input = (body ?? {}) as Record<string, unknown>
    const changed = store.setPromptBindingsActive(
      requireString(input.promptId, 'promptId'),
      input.active === true,
      { actor: optionalString(input.actor) ?? 'user', reason: optionalString(input.reason) },
    )
    return { changed }
  })

  registerRoute(ctx, 'list-bindings', 'list-bindings', (body) => {
    const input = (body ?? {}) as Record<string, unknown>
    return {
      bindings: store.listBindings({
        promptId: optionalString(input.promptId),
        sessionId: optionalString(input.sessionId),
        scope: input.scope ? asScope(input.scope) : undefined,
        active: typeof input.active === 'boolean' ? input.active : undefined,
      }),
    }
  })

  registerRoute(ctx, 'resolve-injections', 'resolve-injections', (body) => {
    const input = (body ?? {}) as Record<string, unknown>
    const sessionId = requireString(input.sessionId, 'sessionId')
    const scope = asScope(input.scope, 'main')
    const resolved = store.resolveInjections(sessionId, scope)
    return {
      injections: resolved.map(({ prompt, binding }) => ({
        promptId: prompt.id,
        title: prompt.title,
        content: prompt.content,
        blockId: `${prompt.id}:${binding.id}`,
        bindingId: binding.id,
        injectMode: binding.injectMode,
        alreadyInjected: binding.injectedAt !== null,
        // When the prompt last entered the context, on the host's clock. The
        // browser compares it with the projection's fold time, so both sides
        // read the same clock.
        injectedAt: binding.injectedAt,
        // Whether THIS turn must carry the block. The host knows when the
        // context was folded, so it can tell a turn that still carries the
        // prompt from one that lost it.
        inject: policy.needsInjection(binding, sessionId),
      })),
    }
  })

  registerRoute(ctx, 'mark-injected', 'mark-injected', (body) => {
    const input = (body ?? {}) as Record<string, unknown>
    const bindingId = Number(input.bindingId)
    if (!Number.isFinite(bindingId)) {
      throw new RouteError(400, 'prompt-brain/bad-request', 'bindingId must be a number')
    }
    store.markInjected(bindingId, optionalString(input.lifecycle) ?? 'first')
    // The browser compares this with the fold time, so it has to be the
    // HOST's clock on both sides.
    return { marked: true, injectedAt: Date.now() }
  })

  registerRoute(ctx, 'audit', 'audit', (body) => {
    const input = (body ?? {}) as Record<string, unknown>
    return {
      entries: store.listAudit({
        promptId: optionalString(input.promptId),
        sessionId: optionalString(input.sessionId),
        limit: typeof input.limit === 'number' ? input.limit : undefined,
      }),
    }
  })

  registerRoute(ctx, 'export', 'export', () => store.exportSnapshot())

  registerRoute(ctx, 'import', 'import', (body) => {
    const snapshot = body as Parameters<PromptStore['importSnapshot']>[0]
    if (!snapshot || !Array.isArray(snapshot.prompts)) {
      throw new RouteError(400, 'prompt-brain/bad-request', 'snapshot with prompts[] is required')
    }
    return store.importSnapshot(snapshot)
  })

  registerRoute(ctx, 'stats', 'stats', () => store.stats())

  // The client reads this to learn that the host half is up. A missing route
  // is the answer when the plugin is switched off.
  registerRoute(ctx, 'state', 'state', () => ({
    enabled: true,
    prompts: store.stats().prompts,
    bindings: store.stats().bindings,
  }))

  // A client-side event the user cannot see in the server console.
  registerRoute(ctx, 'client-log', 'client-log', (body) => {
    const input = (body ?? {}) as Record<string, unknown>
    const where = optionalString(input.where) ?? 'client'
    const detail = optionalString(input.detail) ?? ''
    const level = optionalString(input.level) ?? 'warn'
    if (level === 'info') {
      ctx.logger?.info?.(`prompt-brain: ${where}: %s`, detail)
    } else {
      ctx.logger?.warn?.(`prompt-brain: ${where}: %s`, detail)
    }
    return { logged: true }
  })
}
