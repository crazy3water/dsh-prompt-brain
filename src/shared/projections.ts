/**
 * The session projection the plugin publishes.
 *
 * A projection is the harness' own mechanism for "a value the host folds out
 * of a session's log and pushes to the browser". The plugin uses it to publish
 * exactly one thing: **when the session's context was last folded**.
 *
 * That is the fact the composer dock needs and cannot know on its own: a
 * compaction takes the bound prompts out of the model's context, so the next
 * turn has to carry them again. The host folds the events, the browser
 * subscribes — no polling, no question asked at every turn.
 */

/** The projection key. */
export const CONTEXT_PROJECTION_KEY = 'prompt-brain.context'

/** What the projection carries. */
export interface PromptBrainContext {
  /** How often the context was folded in this session. */
  folds: number
  /** When it was last folded, in epoch milliseconds (the host's clock). */
  lastFoldAt: number
}

declare module '@deepseek-ai/dsh-session-projection/types' {
  interface SessionProjectionMap {
    /** The prompt brain's view of the session's context. */
    'prompt-brain.context': PromptBrainContext
  }
}
