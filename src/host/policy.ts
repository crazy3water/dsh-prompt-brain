/**
 * When a turn must carry a bound prompt.
 *
 * The host owns this decision because only the host knows when the context
 * was folded: a compaction drops the prompt from the model's context, and the
 * next turn has to carry it again.
 *
 * The three policies for a main session:
 *
 * - `main_every_turn` — every turn carries the block. The paranoid mode.
 * - `main_first_turn` — only the first turn carries it. The cheap mode.
 * - `main_first_and_compaction` — the first turn carries it, and so does the
 *   first turn after a compaction. The default: the rule is in the context
 *   exactly as long as the context can hold it.
 */
import type { Binding, InjectMode } from './store'

/**
 * Decides, per binding and per session, whether the next turn needs the
 * prompt.
 */
export class InjectionPolicy {
  /** The last time each session's context was folded. */
  private readonly compactions = new Map<string, number>()

  /**
   * Record that a session's context was folded.
   *
   * @param sessionId - the session whose context was folded.
   * @param at - when it happened, in epoch milliseconds.
   */
  recordCompaction(sessionId: string, at: number): void {
    const previous = this.compactions.get(sessionId) ?? 0
    if (at > previous) this.compactions.set(sessionId, at)
  }

  /**
   * When the session's context was last folded, or `0` when it never was.
   */
  lastCompaction(sessionId: string): number {
    return this.compactions.get(sessionId) ?? 0
  }

  /**
   * Whether the given binding must be carried by the next turn.
   *
   * @param binding - the binding to judge.
   * @param sessionId - the session the turn belongs to.
   */
  needsInjection(binding: Binding, sessionId: string): boolean {
    return needsInjectionFor(binding.injectMode, binding.injectedAt, this.lastCompaction(sessionId))
  }
}

/**
 * The decision, as a pure function.
 *
 * @param mode - the binding's injection mode.
 * @param injectedAt - when the prompt last entered the context, or `null`.
 * @param lastCompaction - when the context was last folded, or `0`.
 */
export function needsInjectionFor(
  mode: InjectMode,
  injectedAt: number | null,
  lastCompaction: number,
): boolean {
  switch (mode) {
    case 'main_every_turn':
      // Every turn carries it.
      return true
    case 'main_first_turn':
      // Only the first turn, ever.
      return injectedAt === null
    case 'main_first_and_compaction':
      // The first turn, and the first turn after the context was folded.
      return injectedAt === null || lastCompaction > injectedAt
    case 'subagent_lifecycle':
      // The subagent path decides on its own: first turn, then a pointer
      // back after a fold.
      return injectedAt === null
    default:
      return false
  }
}
