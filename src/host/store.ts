/**
 * Repository layer for the prompt brain.
 *
 * Everything the client half can see goes through this module; the client
 * never touches the database file directly. All writes also append an audit
 * row so that a user can see who (or what) touched a prompt and why.
 */
import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { SCHEMA_VERSION } from './db'

/** Lifecycle state of a prompt. */
export type PromptStatus = 'active' | 'paused' | 'archived'

/** Which kind of session a prompt targets. */
export type PromptScope = 'main' | 'subagent'

/**
 * How a bound prompt is injected.
 *
 * - `main_every_turn` — prepend a visible block before every user send.
 * - `main_first_turn` — prepend only on the first send of the session.
 * - `subagent_lifecycle` — inject once when the subagent starts, plus one
 *   re-anchor note after a context fold and once when the agent resumes.
 */
export type InjectMode =
  | 'main_every_turn'
  | 'main_first_turn'
  | 'main_first_and_compaction'
  | 'subagent_lifecycle'

/** A stored prompt. */
export interface Prompt {
  id: string
  title: string
  content: string
  tags: string[]
  status: PromptStatus
  scope: PromptScope
  injectMode: InjectMode
  createdAt: number
  updatedAt: number
}

/**
 * When a binding's prompt should be archived automatically.
 *
 * - `manual` — the prompt stays active until somebody archives it.
 * - `on_task_end` — the prompt is archived when the bound subagent finishes.
 */
export type ArchivePolicy = 'manual' | 'on_task_end'

/** A link between a prompt and a session. */
export interface Binding {
  id: number
  promptId: string
  sessionId: string
  scope: PromptScope
  injectMode: InjectMode
  active: boolean
  createdAt: number
  updatedAt: number
  /** Timestamp of the last injection performed for this binding. */
  injectedAt: number | null
  /** Lifecycle marker: `first` | `folded` | `resumed` | `done`. */
  lifecycle: string
  /** Automatic archive rule for this binding. */
  archivePolicy: ArchivePolicy
}

/** One audit record. */
export interface AuditEntry {
  id: number
  promptId: string | null
  action: string
  actor: string
  reason: string | null
  sessionId: string | null
  detail: string | null
  createdAt: number
}

/** A prompt together with the sessions it is bound to. */
export interface PromptWithBindings extends Prompt {
  bindings: Binding[]
}

/** Filter accepted by {@link PromptStore.listPrompts}. */
export interface ListPromptsFilter {
  /** Restrict to one scope. */
  scope?: PromptScope
  /** Restrict to one status. */
  status?: PromptStatus
  /** Include archived prompts (defaults to false). */
  includeArchived?: boolean
  /** Include paused prompts (defaults to true). */
  includePaused?: boolean
  /** Full-text query over title, content and tags. */
  query?: string
  /** Require the prompt to carry this tag. */
  tag?: string
  /** Maximum number of rows (defaults to 200). */
  limit?: number
}

/** Input for {@link PromptStore.createPrompt}. */
export interface CreatePromptInput {
  title: string
  content?: string
  tags?: string[]
  status?: PromptStatus
  scope?: PromptScope
  injectMode?: InjectMode
  id?: string
}

/** Patch accepted by {@link PromptStore.updatePrompt}. */
export interface UpdatePromptInput {
  title?: string
  content?: string
  tags?: string[]
  status?: PromptStatus
  scope?: PromptScope
  injectMode?: InjectMode
}

/** Input for {@link PromptStore.createBinding}. */
export interface CreateBindingInput {
  promptId: string
  sessionId: string
  scope?: PromptScope
  injectMode?: InjectMode
  archivePolicy?: ArchivePolicy
  actor?: string
}

/** A snapshot of the whole database, used for export and restore. */
export interface Snapshot {
  schemaVersion: number
  exportedAt: number
  prompts: Prompt[]
  bindings: Array<Omit<Binding, 'id'>>
  audit: AuditEntry[]
}

const PROMPT_COLUMNS = `id, title, content, tags, status, scope, inject_mode,
  created_at, updated_at`

const BINDING_COLUMNS = `id, prompt_id, session_id, scope, inject_mode, active,
  created_at, updated_at, injected_at, lifecycle, archive_policy`

interface PromptRow {
  id: string
  title: string
  content: string
  tags: string
  status: string
  scope: string
  inject_mode: string
  created_at: number
  updated_at: number
}

/** A prompt row joined with its binding row. */
interface BindingJoinRow extends PromptRow {
  b_id: number
  b_prompt_id: string
  b_session_id: string
  b_scope: string
  b_inject_mode: string
  b_active: number
  b_created_at: number
  b_updated_at: number
  b_injected_at: number | null
  b_lifecycle: string
  b_archive_policy: string
}

interface BindingRow {
  id: number
  prompt_id: string
  session_id: string
  scope: string
  inject_mode: string
  active: number
  created_at: number
  updated_at: number
  injected_at: number | null
  lifecycle: string
  archive_policy: string
}

interface AuditRow {
  id: number
  prompt_id: string | null
  action: string
  actor: string
  reason: string | null
  session_id: string | null
  detail: string | null
  created_at: number
}

function parseTags(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) return parsed.filter((t): t is string => typeof t === 'string')
  } catch {
    // Fall through to the plain-text interpretation.
  }
  return raw
    .split(/[,\s]+/)
    .map((t) => t.trim())
    .filter(Boolean)
}

function toPrompt(row: PromptRow): Prompt {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    tags: parseTags(row.tags),
    status: row.status as PromptStatus,
    scope: row.scope as PromptScope,
    injectMode: row.inject_mode as InjectMode,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function toBinding(row: BindingRow): Binding {
  return {
    id: row.id,
    promptId: row.prompt_id,
    sessionId: row.session_id,
    scope: row.scope as PromptScope,
    injectMode: row.inject_mode as InjectMode,
    active: row.active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    injectedAt: row.injected_at ?? null,
    lifecycle: row.lifecycle,
    archivePolicy: (row.archive_policy as ArchivePolicy) ?? 'manual',
  }
}

function toAudit(row: AuditRow): AuditEntry {
  return {
    id: row.id,
    promptId: row.prompt_id,
    action: row.action,
    actor: row.actor,
    reason: row.reason,
    sessionId: row.session_id,
    detail: row.detail,
    createdAt: row.created_at,
  }
}

function normalizeTags(tags: readonly string[] | undefined): string[] {
  if (!tags) return []
  const seen = new Set<string>()
  for (const tag of tags) {
    const trimmed = tag.trim()
    if (!trimmed) continue
    seen.add(trimmed)
  }
  return [...seen]
}

function defaultInjectMode(scope: PromptScope): InjectMode {
  // A main session gets the prompt in its first turn and again after every
  // compression: the rule stays in the context exactly as long as it can.
  return scope === 'subagent' ? 'subagent_lifecycle' : 'main_first_and_compaction'
}

/**
 * All database reads and writes for prompts, bindings and audit records.
 */
export class PromptStore {
  constructor(private readonly db: DatabaseSync) {}

  // ---------------------------------------------------------------- prompts

  /** Create a prompt and index it for search. */
  createPrompt(input: CreatePromptInput): Prompt {
    const now = Date.now()
    const id = input.id ?? randomUUID()
    const scope = input.scope ?? 'main'
    const prompt: Prompt = {
      id,
      title: input.title.trim() || 'Untitled prompt',
      content: input.content ?? '',
      tags: normalizeTags(input.tags),
      status: input.status ?? 'active',
      scope,
      injectMode: input.injectMode ?? defaultInjectMode(scope),
      createdAt: now,
      updatedAt: now,
    }
    this.db
      .prepare(
        `INSERT INTO prompts (${PROMPT_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        prompt.id,
        prompt.title,
        prompt.content,
        JSON.stringify(prompt.tags),
        prompt.status,
        prompt.scope,
        prompt.injectMode,
        prompt.createdAt,
        prompt.updatedAt,
      )
    this.indexPrompt(prompt)
    this.recordAudit({
      promptId: prompt.id,
      action: 'prompt.create',
      actor: 'user',
      detail: prompt.title,
    })
    return prompt
  }

  /** Fetch a single prompt, or `undefined` when it does not exist. */
  getPrompt(id: string): Prompt | undefined {
    const row = this.db
      .prepare(`SELECT ${PROMPT_COLUMNS} FROM prompts WHERE id = ?`)
      .get(id) as PromptRow | undefined
    return row ? toPrompt(row) : undefined
  }

  /**
   * List prompts with optional scope/status/search filters.
   *
   * Archived prompts are hidden unless `includeArchived` is set, which is what
   * the sidebar's "active" view relies on.
   */
  listPrompts(filter: ListPromptsFilter = {}): Prompt[] {
    const conditions: string[] = []
    const params: Array<string | number> = []

    if (filter.scope) {
      conditions.push('p.scope = ?')
      params.push(filter.scope)
    }
    if (filter.status) {
      conditions.push('p.status = ?')
      params.push(filter.status)
    } else {
      if (!filter.includeArchived) conditions.push("p.status != 'archived'")
      if (filter.includePaused === false) conditions.push("p.status != 'paused'")
    }
    if (filter.tag) {
      conditions.push('p.tags LIKE ?')
      params.push(`%"${filter.tag}"%`)
    }

    let ids: string[] | undefined
    const query = filter.query?.trim()
    if (query) {
      ids = this.searchIds(query)
      if (ids.length === 0) return []
      conditions.push(`p.id IN (${ids.map(() => '?').join(', ')})`)
      params.push(...ids)
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    const limit = Math.min(Math.max(filter.limit ?? 200, 1), 1000)
    const rows = this.db
      .prepare(
        `SELECT ${PROMPT_COLUMNS.replace(/(\w+)/g, 'p.$1')} FROM prompts p ${where}
         ORDER BY p.updated_at DESC LIMIT ?`,
      )
      .all(...params, limit) as unknown as PromptRow[]
    return rows.map(toPrompt)
  }

  /**
   * Resolve a free-text query to prompt ids.
   *
   * The FTS5 index uses the trigram tokenizer, so CJK substrings of three or
   * more characters are matched exactly. Shorter queries fall back to a LIKE
   * scan, and a LIKE scan also backfills when FTS returns nothing so that a
   * two-character Chinese term still finds its prompt.
   */
  searchIds(query: string): string[] {
    const trimmed = query.trim()
    if (!trimmed) return []

    const ids = new Set<string>()
    const ftsQuery = this.buildFtsQuery(trimmed)

    if (ftsQuery && [...trimmed].length >= 3) {
      try {
        const rows = this.db
          .prepare(
            `SELECT prompt_id FROM prompts_fts WHERE prompts_fts MATCH ? ORDER BY rank LIMIT 200`,
          )
          .all(ftsQuery) as unknown as Array<{ prompt_id: string }>
        for (const row of rows) ids.add(row.prompt_id)
      } catch {
        // Malformed MATCH expression — fall through to the LIKE scan.
      }
    }

    if (ids.size === 0) {
      const rows = this.db
        .prepare(
          `SELECT id FROM prompts
           WHERE title LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\' OR tags LIKE ? ESCAPE '\\'
           LIMIT 200`,
        )
        .all(`%${escapeLike(trimmed)}%`, `%${escapeLike(trimmed)}%`, `%${escapeLike(trimmed)}%`) as Array<{
        id: string
      }>
      for (const row of rows) ids.add(row.id)
    }

    return [...ids]
  }

  /**
   * Build a safe FTS5 MATCH expression from a user query.
   *
   * Every term is quoted, so FTS operators in user input cannot leak.
   */
  private buildFtsQuery(query: string): string | null {
    const terms = query.split(/\s+/).map((t) => t.trim()).filter(Boolean)
    if (!terms.length) return null
    const quoted = terms.map((term) => `"${term.replace(/"/g, '""')}"`)
    return quoted.join(' AND ')
  }

  /** Patch a prompt and re-index it. */
  updatePrompt(id: string, patch: UpdatePromptInput): Prompt | undefined {
    const existing = this.getPrompt(id)
    if (!existing) return undefined

    const next: Prompt = {
      ...existing,
      ...patch,
      tags: patch.tags ? normalizeTags(patch.tags) : existing.tags,
      updatedAt: Date.now(),
    }

    this.db
      .prepare(
        `UPDATE prompts SET title = ?, content = ?, tags = ?, status = ?, scope = ?,
         inject_mode = ?, updated_at = ? WHERE id = ?`,
      )
      .run(
        next.title,
        next.content,
        JSON.stringify(next.tags),
        next.status,
        next.scope,
        next.injectMode,
        next.updatedAt,
        id,
      )

    this.reindexPrompt(next)
    this.recordAudit({
      promptId: id,
      action: 'prompt.update',
      actor: 'user',
      detail: changedFields(existing, next).join(','),
    })
    return next
  }

  /** Delete a prompt together with its bindings and search index entry. */
  deletePrompt(id: string, actor = 'user'): boolean {
    const existing = this.getPrompt(id)
    if (!existing) return false
    this.db.prepare('DELETE FROM prompts WHERE id = ?').run(id)
    this.db.prepare('DELETE FROM prompts_fts WHERE prompt_id = ?').run(id)
    this.recordAudit({
      promptId: id,
      action: 'prompt.delete',
      actor,
      reason: existing.title,
    })
    return true
  }

  /**
   * Change a prompt's status and keep bindings consistent.
   *
   * Archiving deactivates every binding; reactivating restores them.
   */
  setPromptStatus(
    id: string,
    status: PromptStatus,
    options: { actor?: string; reason?: string } = {},
  ): Prompt | undefined {
    const actor = options.actor ?? 'user'
    const existing = this.getPrompt(id)
    if (!existing) return undefined

    const updated = this.updatePrompt(id, { status })
    if (!updated) return undefined

    if (status === 'archived') {
      this.db
        .prepare('UPDATE bindings SET active = 0, updated_at = ? WHERE prompt_id = ?')
        .run(Date.now(), id)
      this.recordAudit({
        promptId: id,
        action: 'prompt.archive',
        actor,
        reason: options.reason ?? null,
      })
    } else if (status === 'active' && existing.status === 'archived') {
      this.db
        .prepare('UPDATE bindings SET active = 1, updated_at = ? WHERE prompt_id = ?')
        .run(Date.now(), id)
      this.recordAudit({
        promptId: id,
        action: 'prompt.restore',
        actor,
        reason: options.reason ?? null,
      })
    }

    return this.getPrompt(id)
  }

  // --------------------------------------------------------------- bindings

  /**
   * Bind a prompt to a session.
   *
   * Re-binding the same (prompt, session, scope) triple reactivates the
   * existing row instead of creating a duplicate.
   */
  createBinding(input: CreateBindingInput): Binding {
    const scope = input.scope ?? 'main'
    const now = Date.now()
    const injectMode = input.injectMode ?? defaultInjectMode(scope)
    const archivePolicy = input.archivePolicy ?? 'manual'
    const prompt = this.getPrompt(input.promptId)
    const existing = this.db
      .prepare(
        `SELECT ${BINDING_COLUMNS} FROM bindings
         WHERE prompt_id = ? AND session_id = ? AND scope = ?`,
      )
      .get(input.promptId, input.sessionId, scope) as BindingRow | undefined

    if (existing) {
      this.db
        .prepare(
          `UPDATE bindings SET active = 1, inject_mode = ?, archive_policy = ?, updated_at = ?,
           lifecycle = 'first', injected_at = NULL WHERE id = ?`,
        )
        .run(injectMode, archivePolicy, now, existing.id)
      this.recordAudit({
        promptId: input.promptId,
        action: 'binding.rebind',
        actor: input.actor ?? 'user',
        sessionId: input.sessionId,
        detail: scope,
      })
      return this.getBinding(existing.id)!
    }

    const result = this.db
      .prepare(
        `INSERT INTO bindings (prompt_id, session_id, scope, inject_mode, active, created_at, updated_at, lifecycle, archive_policy)
         VALUES (?, ?, ?, ?, 1, ?, ?, 'first', ?)`,
      )
      .run(input.promptId, input.sessionId, scope, injectMode, now, now, archivePolicy)

    this.recordAudit({
      promptId: input.promptId,
      action: 'binding.create',
      actor: input.actor ?? 'user',
      sessionId: input.sessionId,
      detail: scope,
    })

    // A prompt that is not active yet becomes active when it is bound.
    if (prompt && prompt.status === 'archived') {
      this.db
        .prepare("UPDATE prompts SET status = 'active', updated_at = ? WHERE id = ?")
        .run(now, input.promptId)
      this.reindexPrompt(this.getPrompt(input.promptId)!)
    }

    return this.getBinding(Number(result.lastInsertRowid))!
  }

  /** Fetch a binding by row id. */
  getBinding(id: number): Binding | undefined {
    const row = this.db
      .prepare(`SELECT ${BINDING_COLUMNS} FROM bindings WHERE id = ?`)
      .get(id) as BindingRow | undefined
    return row ? toBinding(row) : undefined
  }

  /** List bindings, optionally filtered. */
  listBindings(
    filter: {
      promptId?: string
      sessionId?: string
      scope?: PromptScope
      active?: boolean
    } = {},
  ): Binding[] {
    const conditions: string[] = []
    const params: Array<string | number> = []
    if (filter.promptId) {
      conditions.push('prompt_id = ?')
      params.push(filter.promptId)
    }
    if (filter.sessionId) {
      conditions.push('session_id = ?')
      params.push(filter.sessionId)
    }
    if (filter.scope) {
      conditions.push('scope = ?')
      params.push(filter.scope)
    }
    if (filter.active !== undefined) {
      conditions.push('active = ?')
      params.push(filter.active ? 1 : 0)
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    const rows = this.db
      .prepare(`SELECT ${BINDING_COLUMNS} FROM bindings ${where} ORDER BY id DESC`)
      .all(...params) as unknown as BindingRow[]
    return rows.map(toBinding)
  }

  /**
   * Remove a single binding.
   *
   * `deactivate` keeps the row but flips it to inactive, which is how a paused
   * binding is represented.
   */
  removeBinding(
    input: { promptId: string; sessionId: string; scope?: PromptScope },
    options: { actor?: string; deactivate?: boolean; reason?: string } = {},
  ): boolean {
    const scope = input.scope ?? 'main'
    const row = this.db
      .prepare(
        'SELECT id FROM bindings WHERE prompt_id = ? AND session_id = ? AND scope = ?',
      )
      .get(input.promptId, input.sessionId, scope) as unknown as { id: number } | undefined
    if (!row) return false

    if (options.deactivate) {
      this.db
        .prepare('UPDATE bindings SET active = 0, updated_at = ? WHERE id = ?')
        .run(Date.now(), row.id)
      this.recordAudit({
        promptId: input.promptId,
        action: 'binding.pause',
        actor: options.actor ?? 'user',
        reason: options.reason ?? null,
        sessionId: input.sessionId,
        detail: scope,
      })
    } else {
      this.db.prepare('DELETE FROM bindings WHERE id = ?').run(row.id)
      this.recordAudit({
        promptId: input.promptId,
        action: 'binding.remove',
        actor: options.actor ?? 'user',
        reason: options.reason ?? null,
        sessionId: input.sessionId,
        detail: scope,
      })
    }
    return true
  }

  /** Remove several bindings of one prompt at once. */
  removeBindings(
    input: { promptId: string; sessionIds: string[]; scope?: PromptScope },
    options: { actor?: string; reason?: string } = {},
  ): number {
    let removed = 0
    for (const sessionId of input.sessionIds) {
      if (
        this.removeBinding(
          { promptId: input.promptId, sessionId, scope: input.scope },
          options,
        )
      ) {
        removed += 1
      }
    }
    return removed
  }

  /** Pause or resume every binding of a prompt. */
  setPromptBindingsActive(
    promptId: string,
    active: boolean,
    options: { actor?: string; reason?: string } = {},
  ): number {
    const result = this.db
      .prepare(
        'UPDATE bindings SET active = ?, updated_at = ? WHERE prompt_id = ?',
      )
      .run(active ? 1 : 0, Date.now(), promptId)
    this.recordAudit({
      promptId,
      action: active ? 'binding.resume' : 'binding.pause',
      actor: options.actor ?? 'user',
      reason: options.reason ?? null,
    })
    return Number(result.changes ?? 0)
  }

  /**
   * Resolve the prompts that must be injected into a session right now.
   *
   * Only active prompts with an active binding of the matching scope are
   * returned. The caller decides whether the inject mode applies to this
   * particular turn.
   */
  resolveInjections(
    sessionId: string,
    scope: PromptScope,
  ): Array<{ prompt: Prompt; binding: Binding }> {
    const rows = this.db
      .prepare(
        `SELECT ${PROMPT_COLUMNS.replace(/(\w+)/g, 'p.$1')},
                b.id AS b_id, b.prompt_id AS b_prompt_id, b.session_id AS b_session_id,
                b.scope AS b_scope, b.inject_mode AS b_inject_mode, b.active AS b_active,
                b.created_at AS b_created_at, b.updated_at AS b_updated_at,
                b.injected_at AS b_injected_at, b.lifecycle AS b_lifecycle,
                b.archive_policy AS b_archive_policy
         FROM bindings b
         JOIN prompts p ON p.id = b.prompt_id
         WHERE b.session_id = ? AND b.scope = ? AND b.active = 1 AND p.status = 'active'
         ORDER BY b.id ASC`,
      )
      .all(sessionId, scope) as unknown as BindingJoinRow[]

    return rows.map((row) => ({
      prompt: toPrompt(row),
      binding: toBinding({
        id: row.b_id,
        prompt_id: row.b_prompt_id,
        session_id: row.b_session_id,
        scope: row.b_scope,
        inject_mode: row.b_inject_mode,
        active: row.b_active,
        created_at: row.b_created_at,
        updated_at: row.b_updated_at,
        injected_at: row.b_injected_at,
        lifecycle: row.b_lifecycle,
        archive_policy: row.b_archive_policy,
      }),
    }))
  }

  /**
   * Resolve the subagent prompts that apply to a child session.
   *
   * A subagent binding targets one of three session ids:
   *
   * - the child session id itself — that one child only;
   * - the parent session id — every child spawned by that parent;
   * - `*` — every subagent in the deployment.
   */
  resolveSubagentInjections(
    subagentSessionId: string,
    parentSessionId: string | undefined,
  ): Array<{ prompt: Prompt; binding: Binding }> {
    const targets = parentSessionId
      ? [subagentSessionId, parentSessionId, '*']
      : [subagentSessionId, '*']
    const placeholders = targets.map(() => '?').join(', ')
    const rows = this.db
      .prepare(
        `SELECT ${PROMPT_COLUMNS.replace(/(\w+)/g, 'p.$1')},
                b.id AS b_id, b.prompt_id AS b_prompt_id, b.session_id AS b_session_id,
                b.scope AS b_scope, b.inject_mode AS b_inject_mode, b.active AS b_active,
                b.created_at AS b_created_at, b.updated_at AS b_updated_at,
                b.injected_at AS b_injected_at, b.lifecycle AS b_lifecycle,
                b.archive_policy AS b_archive_policy
         FROM bindings b
         JOIN prompts p ON p.id = b.prompt_id
         WHERE b.scope = 'subagent' AND b.active = 1 AND p.status = 'active'
           AND b.session_id IN (${placeholders})
           AND b.inject_mode = 'subagent_lifecycle'
         ORDER BY b.id ASC`,
      )
      .all(...targets) as unknown as BindingJoinRow[]

    return rows.map((row) => ({
      prompt: toPrompt(row),
      binding: toBinding({
        id: row.b_id,
        prompt_id: row.b_prompt_id,
        session_id: row.b_session_id,
        scope: row.b_scope,
        inject_mode: row.b_inject_mode,
        active: row.b_active,
        created_at: row.b_created_at,
        updated_at: row.b_updated_at,
        injected_at: row.b_injected_at,
        lifecycle: row.b_lifecycle,
        archive_policy: row.b_archive_policy,
      }),
    }))
  }

  /** Mark a binding as injected and advance its lifecycle marker. */
  markInjected(bindingId: number, lifecycle: string): void {
    this.db
      .prepare(
        "UPDATE bindings SET injected_at = ?, lifecycle = ?, updated_at = ? WHERE id = ?",
      )
      .run(Date.now(), lifecycle, Date.now(), bindingId)
  }

  /** Whether a binding has already been injected at least once. */
  hasInjected(bindingId: number): boolean {
    const row = this.db
      .prepare('SELECT injected_at FROM bindings WHERE id = ?')
      .get(bindingId) as unknown as { injected_at: number | null } | undefined
    return (row?.injected_at ?? null) !== null
  }

  // ------------------------------------------------------------------ audit

  /** Append an audit record. */
  recordAudit(entry: {
    promptId?: string | null
    action: string
    actor?: string
    reason?: string | null
    sessionId?: string | null
    detail?: string | null
  }): void {
    this.db
      .prepare(
        `INSERT INTO audit (prompt_id, action, actor, reason, session_id, detail, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.promptId ?? null,
        entry.action,
        entry.actor ?? 'user',
        entry.reason ?? null,
        entry.sessionId ?? null,
        entry.detail ?? null,
        Date.now(),
      )
  }

  /** Read audit records, newest first. */
  listAudit(filter: { promptId?: string; sessionId?: string; limit?: number } = {}): AuditEntry[] {
    const conditions: string[] = []
    const params: Array<string | number> = []
    if (filter.promptId) {
      conditions.push('prompt_id = ?')
      params.push(filter.promptId)
    }
    if (filter.sessionId) {
      conditions.push('session_id = ?')
      params.push(filter.sessionId)
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    const limit = Math.min(Math.max(filter.limit ?? 100, 1), 1000)
    const rows = this.db
      .prepare(`SELECT id, prompt_id, action, actor, reason, session_id, detail, created_at FROM audit ${where} ORDER BY id DESC LIMIT ?`)
      .all(...params, limit) as unknown as AuditRow[]
    return rows.map(toAudit)
  }

  // ---------------------------------------------------------------- search

  /** Write (or rewrite) the FTS entry for a prompt. */
  private indexPrompt(prompt: Prompt): void {
    this.db.prepare('DELETE FROM prompts_fts WHERE prompt_id = ?').run(prompt.id)
    this.db
      .prepare(
        'INSERT INTO prompts_fts (prompt_id, title, content, tags) VALUES (?, ?, ?, ?)',
      )
      .run(prompt.id, prompt.title, prompt.content, prompt.tags.join(' '))
  }

  /** Re-index a prompt after an update. */
  private reindexPrompt(prompt: Prompt): void {
    this.indexPrompt(prompt)
  }

  // --------------------------------------------------------------- snapshot

  /** Export the whole database as a JSON-serialisable snapshot. */
  exportSnapshot(): Snapshot {
    const prompts = (
      this.db.prepare(`SELECT ${PROMPT_COLUMNS} FROM prompts ORDER BY created_at ASC`).all() as unknown as PromptRow[]
    ).map(toPrompt)
    const bindings = (
      this.db.prepare(`SELECT ${BINDING_COLUMNS} FROM bindings ORDER BY id ASC`).all() as unknown as BindingRow[]
    ).map(toBinding)
    const audit = (
      this.db
        .prepare(
          'SELECT id, prompt_id, action, actor, reason, session_id, detail, created_at FROM audit ORDER BY id ASC LIMIT 5000',
        )
        .all() as unknown as AuditRow[]
    ).map(toAudit)

    return {
      schemaVersion: SCHEMA_VERSION,
      exportedAt: Date.now(),
      prompts,
      bindings: bindings.map(({ id: _id, ...rest }) => rest),
      audit,
    }
  }

  /** Restore a snapshot, replacing the current contents. */
  importSnapshot(snapshot: Snapshot): { prompts: number; bindings: number } {
    const now = Date.now()
    this.db.exec('BEGIN')
    try {
      this.db.exec('DELETE FROM bindings')
      this.db.exec('DELETE FROM prompts')
      this.db.exec('DELETE FROM prompts_fts')

      for (const prompt of snapshot.prompts) {
        this.db
          .prepare(
            `INSERT OR REPLACE INTO prompts (${PROMPT_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            prompt.id,
            prompt.title,
            prompt.content,
            JSON.stringify(prompt.tags),
            prompt.status,
            prompt.scope,
            prompt.injectMode,
            prompt.createdAt ?? now,
            prompt.updatedAt ?? now,
          )
        this.indexPrompt(prompt)
      }

      for (const binding of snapshot.bindings) {
        this.db
          .prepare(
            `INSERT INTO bindings (prompt_id, session_id, scope, inject_mode, active, created_at, updated_at, injected_at, lifecycle, archive_policy)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            binding.promptId,
            binding.sessionId,
            binding.scope,
            binding.injectMode,
            binding.active ? 1 : 0,
            binding.createdAt ?? now,
            binding.updatedAt ?? now,
            binding.injectedAt ?? null,
            binding.lifecycle ?? 'first',
            binding.archivePolicy ?? 'manual',
          )
      }

      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }

    return { prompts: snapshot.prompts.length, bindings: snapshot.bindings.length }
  }

  /** Count rows per table, for the sidebar footer. */
  stats(): { prompts: number; bindings: number; audit: number } {
    const prompts = (
      this.db.prepare('SELECT COUNT(*) AS n FROM prompts').get() as unknown as { n: number }
    ).n
    const bindings = (
      this.db.prepare('SELECT COUNT(*) AS n FROM bindings').get() as unknown as { n: number }
    ).n
    const audit = (this.db.prepare('SELECT COUNT(*) AS n FROM audit').get() as unknown as { n: number }).n
    return { prompts, bindings, audit }
  }
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`)
}

function changedFields(before: Prompt, after: Prompt): string[] {
  const fields: string[] = []
  if (before.title !== after.title) fields.push('title')
  if (before.content !== after.content) fields.push('content')
  if (JSON.stringify(before.tags) !== JSON.stringify(after.tags)) fields.push('tags')
  if (before.status !== after.status) fields.push('status')
  if (before.scope !== after.scope) fields.push('scope')
  if (before.injectMode !== after.injectMode) fields.push('inject_mode')
  return fields
}
