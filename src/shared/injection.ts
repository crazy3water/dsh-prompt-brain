/**
 * The decision the composer dock makes about the draft.
 *
 * It is a pure function on purpose: the whole "when does this turn carry the
 * prompt" question can be tested without a browser, and the client and the
 * host can agree on it.
 *
 * The decision is made in the BROWSER, from two facts that both come from the
 * host's clock:
 *
 * - when the prompt last entered the context (`injectedAt`), and
 * - when the session's context was last folded (`lastFoldAt`).
 *
 * A prompt is missing from the context when the fold came after the
 * injection. The browser never asks the host to work that out.
 */
import { buildPromptBlock, hasBlock } from './protocol'
import type { WireInjection } from './protocol'

/** What the dock knows about the composer right now. */
export interface DraftState {
  /** The draft as it was at the previous look. */
  previousDraft: string
  /** The draft as it is now. */
  draft: string
  /** The composer's phase; only `plain` accepts edits. */
  phase: string
}

/** The context facts the decision needs. */
export interface InjectionContext {
  /**
   * When the session's context was last folded, or `null` when the browser
   * cannot know it (no projection) — then the host's own verdict is used.
   */
  lastFoldAt: number | null
  /** When a given prompt last entered the context. */
  injectedAt: (injection: WireInjection) => number | null
}

/** What the dock decided to do. */
export interface InjectionDecision {
  /** The text to prepend, empty when there is nothing to do. */
  text: string
  /** The injections this decision covers. */
  injections: WireInjection[]
  /** The prompt whose block the user removed, when they did. */
  removed: WireInjection | null
}

/**
 * Whether a bound prompt has to be carried by the turn that is being composed.
 *
 * @param injection - the prompt and its binding.
 * @param context - the fold and injection facts.
 */
export function needsInjectionNow(
  injection: WireInjection,
  context: InjectionContext,
): boolean {
  const injectedAt = context.injectedAt(injection)
  switch (injection.injectMode) {
    case 'main_every_turn':
      // Every turn carries it.
      return true
    case 'main_first_turn':
      // Only the first turn, ever.
      return injectedAt === null
    case 'main_first_and_compaction':
      // The first turn, and the first turn after the context was folded.
      if (injectedAt === null) return true
      if (context.lastFoldAt === null) {
        // The browser cannot see the folds; the host's verdict stands.
        return injection.inject
      }
      return context.lastFoldAt > injectedAt
    default:
      return false
  }
}

/**
 * Decide what has to happen to the draft.
 *
 * Three rules, in this order:
 *
 * 1. the user removed a block that was prepended — ask whether the binding
 *    should go, and do not put the block back in this round;
 * 2. a bound prompt that this turn must carry and that is not in the draft —
 *    prepend it;
 * 3. nothing to do.
 *
 * The removal check needs a real change of the draft; the prepending does
 * not, because the bound prompts may only become known after the composer
 * was already empty.
 *
 * @param state - the composer's state.
 * @param injections - the prompts bound to this session.
 * @param suppressed - the prompts the user removed and kept bound.
 * @param context - the fold and injection facts.
 */
export function decideInjection(
  state: DraftState,
  injections: readonly WireInjection[],
  suppressed: readonly string[],
  context: InjectionContext,
): InjectionDecision {
  const empty: InjectionDecision = { text: '', injections: [], removed: null }

  // Only a plain composer accepts edits.
  if (state.phase !== 'plain') return empty

  // The user deleted a block: ask before touching the binding again.
  if (state.previousDraft !== state.draft && state.draft.trim()) {
    const removed = injections.find(
      (injection) =>
        hasBlock(state.previousDraft, injection.title) &&
        !hasBlock(state.draft, injection.title),
    )
    if (removed) return { text: '', injections: [], removed }
  }

  const wanted = injections.filter(
    (injection) =>
      needsInjectionNow(injection, context) &&
      !suppressed.includes(injection.promptId),
  )
  const missing = wanted.filter(
    (injection) => !hasBlock(state.draft, injection.title),
  )
  if (!missing.length) return empty

  return {
    text: missing
      .map((injection) => buildPromptBlock(injection.title, injection.content))
      .join(''),
    injections: missing,
    removed: null,
  }
}
