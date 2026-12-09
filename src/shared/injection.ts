/**
 * The decision the composer dock makes about the draft.
 *
 * It is a pure function on purpose: the whole "when does this turn carry the
 * prompt" question can be tested without a browser, and the client and the
 * host can agree on it.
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
 * @param injections - the prompts bound to this session, with the host's
 *   verdict on whether this turn must carry them.
 * @param suppressed - the prompts the user removed and kept bound.
 */
export function decideInjection(
  state: DraftState,
  injections: readonly WireInjection[],
  suppressed: readonly string[],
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

  // Only the prompts the host says this turn must carry.
  const wanted = injections.filter(
    (injection) => injection.inject && !suppressed.includes(injection.promptId),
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
