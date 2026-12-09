/**
 * Wire protocol shared by the host half and the browser half.
 *
 * The client never reads the SQLite file: every read and write goes through
 * the Host IPC bridge at `/api/dsh-prompt-brain/*`.
 */

/** Base path of every host route. */
export const API_BASE = '/api/dsh-prompt-brain'

/**
 * Every injection mode.
 *
 * ONE list, so that the validator, the tool schema and the picker cannot
 * drift apart — a mode the validator does not know is silently replaced by
 * the default, which is how a choice used to come back changed.
 */
export const INJECT_MODES = [
  'main_every_turn',
  'main_first_turn',
  'main_first_and_compaction',
  'subagent_lifecycle',
] as const

/** One injection mode. */
export type InjectMode = (typeof INJECT_MODES)[number]

/** The mode a new main-session prompt gets. */
export const DEFAULT_MAIN_MODE: InjectMode = 'main_first_and_compaction'

/** Prefix used for the visible prompt block injected into a composer draft. */
export const BLOCK_PREFIX = '【提示词块'

/** Prefix used for the short re-anchor note injected after a context fold. */
export const REANCHOR_PREFIX = '【提示词指回'

/** A prompt as seen by the client. */
export interface WirePrompt {
  id: string
  title: string
  content: string
  tags: string[]
  status: 'active' | 'paused' | 'archived'
  scope: 'main' | 'subagent'
  injectMode:
    | 'main_every_turn'
    | 'main_first_turn'
    | 'main_first_and_compaction'
    | 'subagent_lifecycle'
  createdAt: number
  updatedAt: number
}

/** A binding as seen by the client. */
export interface WireBinding {
  id: number
  promptId: string
  sessionId: string
  scope: 'main' | 'subagent'
  injectMode:
    | 'main_every_turn'
    | 'main_first_turn'
    | 'main_first_and_compaction'
    | 'subagent_lifecycle'
  active: boolean
  createdAt: number
  updatedAt: number
  injectedAt: number | null
  lifecycle: string
}

/** A prompt plus its bindings. */
export interface WirePromptWithBindings extends WirePrompt {
  bindings: WireBinding[]
}

/** A prompt that should be injected into the current composer draft. */
export interface WireInjection {
  promptId: string
  title: string
  content: string
  blockId: string
  /** Id of the binding that carries this injection; used to mark it injected. */
  bindingId: number
  injectMode: WirePrompt['injectMode']
  alreadyInjected: boolean
  /** When the prompt last entered the context, on the host's clock. */
  injectedAt: number | null
  /**
   * Whether THIS turn must carry the block.
   *
   * The host decides: it knows when the context was last folded, so it can
   * tell a turn that still carries the prompt from one that lost it.
   */
  inject: boolean
}

/** Uniform envelope used by every route. */
export interface WireEnvelope<T> {
  ok: boolean
  value?: T
  error?: { code: string; message: string }
}

/**
 * Build the visible block that is prepended to the composer draft.
 *
 * The block is plain text on purpose: the user can read it, edit it or delete
 * it, exactly like any other text in the input box.
 */
export function buildPromptBlock(title: string, content: string): string {
  return `${BLOCK_PREFIX} · ${title}】\n${content.trim()}\n`
}

/**
 * Build the short note that re-anchors a prompt after the subagent context
 * was folded. It points at the prompt instead of repeating the whole body.
 */
export function buildReanchorNote(title: string, content: string): string {
  const preview = content.trim().split('\n')[0]?.slice(0, 120) ?? ''
  return `${REANCHOR_PREFIX} · ${title}】（上下文已折叠，提示词仍然生效）\n${preview}\n`
}

/**
 * Detect whether a draft already carries the block for the given prompt.
 *
 * Used to avoid stacking the same block twice when the user sends twice
 * without the draft being cleared.
 */
export function hasBlock(draft: string, title: string): boolean {
  return draft.includes(`${BLOCK_PREFIX} · ${title}】`)
}
