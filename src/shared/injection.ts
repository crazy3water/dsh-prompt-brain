/**
 * The decision the composer dock makes on every draft change.
 *
 * It is a pure function on purpose: the visible, per-turn prepending is the
 * heart of the plugin, and a pure decision is easy to reason about and to
 * test without a browser.
 */
import { buildPromptBlock, hasBlock } from './protocol'
import type { WireInjection } from './protocol'

/** What the dock has to know about the composer. */
export interface DraftState {
  /** The draft as it was before the change. */
  previousDraft: string
  /** The draft as it is now. */
  draft: string
  /** The composer phase; only `plain` accepts edits. */
  phase: string
}

/** The outcome of one decision. */
export interface InjectionDecision {
  /** The text to prepend to the draft; empty when nothing is missing. */
  text: string
  /** The injections the text was built from. */
  injections: WireInjection[]
  /** The injection the user removed from the draft, when there is one. */
  removed: WireInjection | null
}

/**
 * Decide what has to happen to the draft.
 *
 * Three rules, in this order:
 *
 * 1. the user removed a block that was prepended — ask whether the binding
 *    should go, and do not put the block back in this round;
 * 2. a bound prompt that is not in the draft — prepend it;
 * 3. nothing to do.
 *
 * The removal check needs a real change of the draft; the prepending does
 * not, because the bound prompts may only become known after the composer
 * was already empty.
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

  const missing = injections.filter((injection) => {
    if (suppressed.includes(injection.promptId)) return false
    if (injection.injectMode === 'main_first_turn' && injection.alreadyInjected) {
      return false
    }
    return !hasBlock(state.draft, injection.title)
  })
  if (!missing.length) return empty

  return {
    text: missing
      .map((injection) => buildPromptBlock(injection.title, injection.content))
      .join(''),
    injections: missing,
    removed: null,
  }
}

/**
 * Whether an injection should be prepended right now.
 *
 * `main_every_turn` is prepended on every turn, `main_first_turn` only until
 * it was injected once.
 */
export function shouldPrepend(injection: WireInjection): boolean {
  if (injection.injectMode === 'main_first_turn' && injection.alreadyInjected) {
    return false
  }
  return true
}
