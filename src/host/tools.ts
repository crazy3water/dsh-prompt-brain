/**
 * Model-facing tools of the prompt brain.
 *
 * `share_prompt_to_subagents` is the channel the main agent uses to park a
 * prompt in the library and hand it to its subagents. `archive_prompt` closes
 * a prompt again. `list_prompt_library` lets the agent look at what is stored.
 *
 * The tool definitions are written as plain JSON Schema instead of going
 * through `defineTool` from `@deepseek-ai/dsh-tools`: a plugin installed in a
 * profile cannot resolve that package at runtime, so the schema handling it
 * would provide is reproduced here (see `schema.ts`).
 */
import type { Context } from '@deepseek-ai/cordis'
import type { ToolDefinition, ToolRunContext } from '@deepseek-ai/dsh-tools'
import type { PromptStore } from './store'
import { validateAgainstSchema } from './schema'
import type { JsonSchema } from './schema'
import { DEFAULT_MAIN_MODE, INJECT_MODES } from '../shared/protocol'

/** Which subagents a shared prompt should reach. */
const TARGET_SCOPES = ['subagents', 'all', 'self'] as const

/** When a shared prompt should be archived automatically. */
const ARCHIVE_POLICIES = ['manual', 'on_task_end'] as const

/** The wildcard target: every subagent of the deployment. */
export const ALL_SUBAGENTS = '*'

/**
 * Validate the model arguments against the declared parameter schema.
 *
 * The harness validates tool arguments against the same schema before the
 * body runs; this guard keeps the tool honest when it is called directly.
 */
function checkArguments(
  definition: ToolDefinition,
  args: unknown,
): Record<string, unknown> {
  const schema = definition.parameters as JsonSchema
  const violations = validateAgainstSchema(schema, args, 'arguments')
  if (violations.length) {
    throw new Error(`invalid arguments for ${definition.name}: ${violations.join('; ')}`)
  }
  return (args ?? {}) as Record<string, unknown>
}

/** The agent that called the tool, when the harness tells us. */
function callerAgent(exec: ToolRunContext): string {
  const agent = (exec as { agent?: { id?: unknown } }).agent
  return agent?.id === undefined ? 'unknown' : String(agent.id)
}

/**
 * Install the prompt brain tools on the host context.
 *
 * The tool registry is owned by the tools service, not by this plugin: the
 * registration is an effect of the *service's* context and therefore outlives
 * the plugin's own fiber. The returned disposer takes the tools out again, so
 * that unloading the plugin really leaves the harness as it found it.
 *
 * @returns a disposer that unregisters every tool this call registered.
 */
export function registerPromptBrainTools(ctx: Context, store: PromptStore): () => void {
  const sharePrompt: ToolDefinition = {
    name: 'share_prompt_to_subagents',
    description:
      'Store a prompt in the prompt library and hand it to subagents. ' +
      'The prompt is injected once into the first turn of every matching ' +
      'subagent (and once again when a subagent is resumed), never every turn.',
    parameters: {
      type: 'object',
      properties: {
        title: {
          type: 'string',
          description: 'Short name of the prompt, used as the visible block label.',
        },
        content: {
          type: 'string',
          description: 'The full prompt text that the subagent has to follow.',
        },
        target_scope: {
          type: 'string',
          enum: [...TARGET_SCOPES],
          description:
            'subagents (default) — every subagent of this agent; ' +
            'all — every subagent of the deployment; ' +
            'self — this agent only.',
        },
        archive_policy: {
          type: 'string',
          enum: [...ARCHIVE_POLICIES],
          description:
            'manual (default) — archive by hand; ' +
            'on_task_end — archive automatically when the task ends.',
        },
        tags: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional labels for searching the library later.',
        },
      },
      required: ['title', 'content'],
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          prompt_id: { type: 'string' },
          title: { type: 'string' },
          scope: { type: 'string', enum: ['main', 'subagent'] },
          target: { type: 'string' },
          inject_mode: {
            type: 'string',
            enum: [...INJECT_MODES],
          },
          archive_policy: { type: 'string', enum: [...ARCHIVE_POLICIES] },
        },
        required: ['prompt_id', 'title', 'scope', 'target', 'inject_mode', 'archive_policy'],
      },
      render: (_args, value) => {
        const row = value as {
          title: string
          prompt_id: string
          target: string
          inject_mode: string
        }
        return [
          {
            type: 'text',
            text:
              `Stored prompt "${row.title}" (${row.prompt_id}). ` +
              `It reaches ${row.target} with ${row.inject_mode}.`,
          },
        ]
      },
    },
    execute(args, exec) {
      const input = checkArguments(sharePrompt, args)
      const title = String(input.title ?? '').trim()
      const content = String(input.content ?? '')
      if (!title) throw new Error('share_prompt_to_subagents requires a title')
      if (!content.trim()) {
        throw new Error('share_prompt_to_subagents requires a non-empty content')
      }
      const caller = callerAgent(exec)
      const targetScope = TARGET_SCOPES.includes(
        input.target_scope as (typeof TARGET_SCOPES)[number],
      )
        ? (input.target_scope as (typeof TARGET_SCOPES)[number])
        : 'subagents'
      const archivePolicy = ARCHIVE_POLICIES.includes(
        input.archive_policy as (typeof ARCHIVE_POLICIES)[number],
      )
        ? (input.archive_policy as (typeof ARCHIVE_POLICIES)[number])
        : 'manual'

      const scope = targetScope === 'self' ? 'main' : 'subagent'
      const target = targetScope === 'all' ? ALL_SUBAGENTS : caller

      const prompt = store.createPrompt({
        title,
        content,
        tags: Array.isArray(input.tags) ? (input.tags as string[]) : [],
        scope,
        injectMode: scope === 'subagent' ? 'subagent_lifecycle' : DEFAULT_MAIN_MODE,
        status: 'active',
      })

      const binding = store.createBinding({
        promptId: prompt.id,
        sessionId: target,
        scope,
        injectMode: scope === 'subagent' ? 'subagent_lifecycle' : DEFAULT_MAIN_MODE,
        archivePolicy,
        actor: 'agent',
      })

      store.recordAudit({
        promptId: prompt.id,
        action: 'tool.share_prompt_to_subagents',
        actor: 'agent',
        sessionId: target,
        detail: `${scope}:${targetScope}:${archivePolicy}`,
      })

      return Promise.resolve({
        prompt_id: prompt.id,
        title: prompt.title,
        scope,
        target,
        inject_mode: binding.injectMode,
        archive_policy: archivePolicy,
      })
    },
    presentCall: (args) => ({
      card: 'generic',
      title: 'Share prompt with subagents',
      kind: 'other',
      rawInput: (args as { title?: string }).title ?? '',
    }),
  }

  const archivePrompt: ToolDefinition = {
    name: 'archive_prompt',
    description:
      'Archive a stored prompt. Archived prompts are never injected again, ' +
      'but their bindings and audit trail stay in the library.',
    parameters: {
      type: 'object',
      properties: {
        prompt_id: {
          type: 'string',
          description: 'Id of the prompt to archive.',
        },
        reason: {
          type: 'string',
          description: 'Why the prompt is archived; written to the audit log.',
        },
      },
      required: ['prompt_id'],
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          prompt_id: { type: 'string' },
          archived: { type: 'boolean' },
          title: { type: 'string' },
        },
        required: ['prompt_id', 'archived', 'title'],
      },
      render: (_args, value) => {
        const row = value as { archived: boolean; title: string; prompt_id: string }
        return [
          {
            type: 'text',
            text: row.archived
              ? `Archived prompt "${row.title}" (${row.prompt_id}).`
              : `Prompt ${row.prompt_id} was not found.`,
          },
        ]
      },
    },
    execute(args, exec) {
      const input = checkArguments(archivePrompt, args)
      const promptId = String(input.prompt_id ?? '').trim()
      if (!promptId) throw new Error('archive_prompt requires a prompt_id')
      const actor = `agent:${callerAgent(exec)}`
      const prompt = store.setPromptStatus(promptId, 'archived', {
        actor,
        reason: typeof input.reason === 'string' ? input.reason : undefined,
      })
      if (!prompt) {
        return Promise.resolve({ prompt_id: promptId, archived: false, title: '' })
      }
      store.recordAudit({
        promptId,
        action: 'tool.archive_prompt',
        actor,
        reason: typeof input.reason === 'string' ? input.reason : undefined,
      })
      return Promise.resolve({
        prompt_id: promptId,
        archived: true,
        title: prompt.title,
      })
    },
    presentCall: (args) => ({
      card: 'generic',
      title: 'Archive prompt',
      kind: 'other',
      rawInput: (args as { prompt_id?: string }).prompt_id ?? '',
    }),
  }

  const listLibrary: ToolDefinition = {
    name: 'list_prompt_library',
    description:
      'List the prompts stored in the prompt library, optionally filtered by a ' +
      'search query or a tag.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Free-text search over title, content and tags.',
        },
        scope: {
          type: 'string',
          enum: ['main', 'subagent'],
          description: 'Restrict to one scope.',
        },
        include_archived: {
          type: 'boolean',
          description: 'Include archived prompts (default false).',
        },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          prompts: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                prompt_id: { type: 'string' },
                title: { type: 'string' },
                scope: { type: 'string', enum: ['main', 'subagent'] },
                status: { type: 'string', enum: ['active', 'paused', 'archived'] },
                tags: { type: 'array', items: { type: 'string' } },
                bound_sessions: { type: 'array', items: { type: 'string' } },
              },
              required: ['prompt_id', 'title', 'scope', 'status', 'tags', 'bound_sessions'],
            },
          },
        },
        required: ['prompts'],
      },
      render: (_args, value) => {
        const rows = (value as { prompts: Array<{ title: string; scope: string; status: string; prompt_id: string }> }).prompts
        return [
          {
            type: 'text',
            text:
              rows.length === 0
                ? 'The prompt library is empty.'
                : rows
                    .map(
                      (prompt) =>
                        `${prompt.title} [${prompt.scope}/${prompt.status}] (${prompt.prompt_id})`,
                    )
                    .join('\n'),
          },
        ]
      },
    },
    execute(args) {
      const input = checkArguments(listLibrary, args)
      const prompts = store.listPrompts({
        query: typeof input.query === 'string' ? input.query.trim() || undefined : undefined,
        scope:
          input.scope === 'main' || input.scope === 'subagent'
            ? input.scope
            : undefined,
        includeArchived: input.include_archived === true,
        limit: 50,
      })
      return Promise.resolve({
        prompts: prompts.map((prompt) => ({
          prompt_id: prompt.id,
          title: prompt.title,
          scope: prompt.scope,
          status: prompt.status,
          tags: prompt.tags,
          bound_sessions: store
            .listBindings({ promptId: prompt.id })
            .map((binding) => binding.sessionId),
        })),
      })
    },
    presentCall: () => ({
      card: 'generic',
      title: 'List prompt library',
      kind: 'other',
      rawInput: '',
    }),
  }

  const disposers: (() => void)[] = []
  try {
    disposers.push(ctx.tools.register(sharePrompt))
    disposers.push(ctx.tools.register(archivePrompt))
    disposers.push(ctx.tools.register(listLibrary))
  } catch (error) {
    // A registration that failed must not leave half of the tool set behind.
    for (const dispose of disposers.reverse()) {
      try {
        dispose()
      } catch {
        // Nothing else can be done about a failing disposer.
      }
    }
    throw error
  }
  return () => {
    for (const dispose of disposers.reverse()) {
      try {
        dispose()
      } catch {
        // A tool that cannot be unregistered must not stop the others.
      }
    }
    disposers.length = 0
  }
}
