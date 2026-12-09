/**
 * Subagent lifecycle injection.
 *
 * The rule the user asked for is simple:
 *
 * - a subagent receives a bound prompt exactly once when it starts;
 * - it receives one short "point back at the prompt" note after its context was
 *   folded, not a full repeat every turn;
 * - a resumed subagent is a new lifecycle and receives the prompt once again;
 * - an archived prompt is never injected any more, but its audit trail stays.
 *
 * Nothing here adds a turn. The text is prepended to the messages that already
 * enter the step, so the turn still belongs to the parent agent.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { UserMessage } from '@deepseek-ai/dsh-session'
import type { PreStepDecision } from '@deepseek-ai/dsh-agent'
// The compaction package declares the `compaction/*` session events.
import type { CompactionResult } from '@deepseek-ai/dsh-compaction/types'
import type { PromptStore } from './store'
import type { InjectionPolicy } from './policy'
import { buildPromptBlock, buildReanchorNote } from '../shared/protocol'

/** One injection that is waiting for the next step of a subagent. */
interface PendingInjection {
  /** `full` repeats the whole prompt, `reanchor` only points back at it. */
  kind: 'full' | 'reanchor'
  promptId: string
  title: string
  content: string
  bindingId: number
}

/**
 * Report a failure of this plugin without letting it reach the harness.
 *
 * Every listener the plugin installs wraps its body: a plugin that breaks a
 * step, a session event or a disposal takes the agent's turn down with it.
 */
function reportFailure(ctx: Context, where: string, error: unknown): void {
  try {
    ctx.logger?.warn?.(
      'prompt-brain: %s failed: %s',
      where,
      error instanceof Error ? error.message : String(error),
    )
  } catch {
    // A logger that throws is not worth a second failure.
  }
}

/** What we know about a subagent session. */
interface SubagentInfo {
  parentSessionId: string | undefined
}

/**
 * Prepend text to the first user message of a step.
 *
 * The user-visible order matters: the prompt block has to be the first thing
 * the subagent reads, before its task. When the step carries no user message at
 * all the block becomes its own message, so a prompt is never silently lost.
 */
function prependText(messages: UserMessage[], text: string): UserMessage[] {
  const index = messages.findIndex((message) => message.role === 'user')
  if (index < 0) {
    return [...messages, createUserMessage(text)]
  }
  const target = messages[index]!
  const blocks = target.content ?? []
  const textIndex = blocks.findIndex((block) => block.type === 'text')
  const content =
    textIndex < 0
      ? [{ type: 'text' as const, text }, ...blocks]
      : blocks.map((block, position) =>
          position === textIndex && block.type === 'text'
            ? { type: 'text' as const, text: `${text}\n${block.text}` }
            : block,
        )
  const next = messages.slice()
  next[index] = { ...target, content } as UserMessage
  return next
}

/**
 * Build one user message without importing the harness message factory.
 *
 * `createUserMessage` from `@deepseek-ai/dsh-llm` is a deep-frozen clone with
 * a branded (compile-time only) id, so the same value can be built locally.
 */
function createUserMessage(text: string): UserMessage {
  return {
    id: `prompt-brain-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`,
    role: 'user',
    content: [{ type: 'text', text }],
    source: { kind: 'user' },
  } as unknown as UserMessage
}

/**
 * Install the subagent injection hooks on the host context.
 */
export function registerSubagentLifecycle(
  ctx: Context,
  store: PromptStore,
  policy: InjectionPolicy,
): void {
  /** Injections that are waiting for the next step of a subagent. */
  const pending = new Map<string, PendingInjection[]>()
  /** Subagent sessions we have seen, so disposal can still find the parent. */
  const subagents = new Map<string, SubagentInfo>()

  /** Collect the prompts that apply to a subagent session right now. */
  const plan = (
    sessionId: string,
    parentSessionId: string | undefined,
    kind: PendingInjection['kind'],
  ): void => {
    const resolved = store.resolveSubagentInjections(sessionId, parentSessionId)
    const usable = resolved.filter(({ binding }) =>
      kind === 'full' ? true : binding.injectedAt !== null,
    )
    if (!usable.length) return
    const planned = usable.map(({ prompt, binding }) => ({
      kind,
      promptId: prompt.id,
      title: prompt.title,
      content: prompt.content,
      bindingId: binding.id,
    }))
    const existing = pending.get(sessionId) ?? []
    // A full block always wins over a re-anchor note for the same prompt.
    const merged = [...existing]
    for (const item of planned) {
      const at = merged.findIndex((entry) => entry.promptId === item.promptId)
      if (at < 0) merged.push(item)
      else if (item.kind === 'full') merged[at] = item
    }
    pending.set(sessionId, merged)
  }

  // A subagent session starts: plan one injection for its first step.
  ctx.on('agent/created', (payload) => {
    try {
      const agent = payload.agent
      const sessionId = String(agent.id)
      const header = agent.session?.header
      if (!header || header.origin !== 'subagent') return undefined
      const parentSessionId = header.parentSession
        ? String(header.parentSession)
        : undefined
      subagents.set(sessionId, { parentSessionId })
      // A compaction run is not a lifecycle of its own: the prompt must not be
      // injected twice. The fold gets one short re-anchor note instead.
      if (payload.source === 'compact') {
        plan(sessionId, parentSessionId, 'reanchor')
        return undefined
      }
      // A fresh or resumed agent is a new lifecycle: it gets the prompt once.
      plan(sessionId, parentSessionId, 'full')
    } catch (error) {
      reportFailure(ctx, 'agent/created', error)
    }
    return undefined
  })

  // A context was folded.
  //
  // The moment that matters is the SURFACE REPLACEMENT, not the compaction
  // events: `compaction/start`, `compaction/summary` and `compaction/end` are
  // log-only, and `compaction/end` also fires for an attempt that failed and
  // replaced nothing. The replacement is the `user/message` that carries the
  // surface op `{op: 'replace'}` — and it is exactly what the client's
  // transcript shows as a compaction marker, so both sides agree on the
  // moment the prompt left the context.
  ctx.on('session/event', (session, event) => {
    try {
      if (!session) return
      const op = event.surfaceOp
      const replaced = typeof op === 'object' && op.op === 'replace'
      if (!replaced) return
      // Every session notes the fold: the main session needs it to know that
      // its prompt left the context, a subagent needs it to add one short
      // re-anchor note.
      policy.recordCompaction(String(session.id), event.time)
      const header = session.header
      if (header.origin !== 'subagent') return
      const sessionId = String(session.id)
      if (pending.has(sessionId)) return
      const parentSessionId = header.parentSession
        ? String(header.parentSession)
        : subagents.get(sessionId)?.parentSessionId
      plan(sessionId, parentSessionId, 'reanchor')
    } catch (error) {
      reportFailure(ctx, 'session/event', error)
    }
  })

  // The step is about to run: inject the planned text into its messages.
  ctx.on(
    'agent/pre-step',
    async (payload, next) => {
      const sessionId = String(payload.agent.id)
      // `next()` may only be consumed once. The waterfall marks it consumed
      // *before* it dispatches, so a second call throws
      // "next() called multiple times" and would mask the failure that really
      // happened. The decision is kept so the catch can return it, and every
      // call goes through `enterChain` so the catch knows whether the chain
      // was already entered.
      let decision: PreStepDecision | undefined
      let chainEntered = false
      const enterChain = () => {
        chainEntered = true
        return next()
      }
      try {
        let plans = pending.get(sessionId)
        if (!plans?.length) {
          // Safety net: a subagent whose creation event was missed still gets
          // its prompt, but only for bindings that were never injected. A main
          // session never receives a subagent prompt — and it never pays for
          // a database read either, which keeps this off the hot path.
          const header = payload.agent.session?.header
          if (!header || header.origin !== 'subagent') return enterChain()
          const parentSessionId =
            header.parentSession !== undefined
              ? String(header.parentSession)
              : subagents.get(sessionId)?.parentSessionId
          const fresh = store
            .resolveSubagentInjections(sessionId, parentSessionId)
            .filter(({ binding }) => binding.injectedAt === null)
          if (!fresh.length) return enterChain()
          plans = fresh.map(({ prompt, binding }) => ({
            kind: 'full' as const,
            promptId: prompt.id,
            title: prompt.title,
            content: prompt.content,
            bindingId: binding.id,
          }))
          pending.set(sessionId, plans)
        }

        decision = await enterChain()
        if (decision.kind !== 'enter') return decision

        let messages = decision.messages
        for (const item of plans) {
          const text =
            item.kind === 'reanchor'
              ? buildReanchorNote(item.title, item.content)
              : buildPromptBlock(item.title, item.content)
          messages = prependText(messages, text)
          try {
            store.markInjected(
              item.bindingId,
              item.kind === 'reanchor' ? 'folded' : 'first',
            )
            store.recordAudit({
              promptId: item.promptId,
              action: 'inject.subagent',
              actor: 'subagent',
              sessionId,
              detail: item.kind,
            })
          } catch (error) {
            // The injection already happened; a failed bookkeeping write must
            // not take the step down with it.
            reportFailure(ctx, 'agent/pre-step bookkeeping', error)
          }
        }
        pending.delete(sessionId)
        // Spread the decision so that fields such as `startsRequestSeries` survive.
        return { ...decision, messages }
      } catch (error) {
        // The step belongs to the agent, not to this plugin: a failure here
        // must never change what the model sees.
        reportFailure(ctx, 'agent/pre-step', error)
        if (decision !== undefined) return decision
        if (chainEntered) {
          // The chain was entered and failed. That failure belongs to the
          // agent, so it is passed on unchanged — calling `next()` a second
          // time would raise "next() called multiple times" and hide it.
          throw error
        }
        // The failure happened before the chain was entered (a failed lookup,
        // for instance): the step still belongs to the agent, so the chain
        // runs normally.
        return next()
      }
    },
    { prepend: true },
  )

  // The subagent is gone: drop the plan and honour the auto-archive rule.
  ctx.on('agent/disposed', (payload) => {
    try {
      const sessionId = String(payload.agent.id)
      pending.delete(sessionId)
      const info = subagents.get(sessionId)
      subagents.delete(sessionId)
      if (!info) return
      const targets = [
        sessionId,
        ...(info.parentSessionId ? [info.parentSessionId] : []),
      ]
      for (const binding of store.listBindings({
        scope: 'subagent',
        active: true,
      })) {
        if (!targets.includes(binding.sessionId)) continue
        if (binding.archivePolicy !== 'on_task_end') continue
        store.setPromptStatus(binding.promptId, 'archived', {
          actor: 'subagent',
          reason: 'task ended',
        })
      }
    } catch (error) {
      reportFailure(ctx, 'agent/disposed', error)
    }
  })
}
