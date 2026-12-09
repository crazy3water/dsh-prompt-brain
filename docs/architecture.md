# Architecture

How the prompt library lives inside the DeepSeek Harness, what it stores, and why it
is built the way it is. For installation and daily use, see the
[README](../README.md).

## Contents

- [Design goals](#design-goals)
- [The two injection paths](#the-two-injection-paths)
  - [Main session — a client-side composer dock](#main-session--a-client-side-composer-dock)
  - [Subagents — a host-side lifecycle hook](#subagents--a-host-side-lifecycle-hook)
- [Data model](#data-model)
- [Host IPC](#host-ipc)
- [Module map](#module-map)
- [Zero runtime dependencies](#zero-runtime-dependencies)
- [Tools](#tools)
- [Testing](#testing)

---

## Design goals

1. **The user must see the prompt.** A prompt hidden in a system prompt cannot
   be corrected by the person who notices it is wrong.
2. **A bound prompt must survive context compaction.** The only reliable way
   is to re-create it, which means every turn.
3. **The harness core must not change.** No plugin-priority games, no
   `agent/pre-step` projection for the main session, no core patches.
4. **The plugin must install anywhere.** A published tarball has to work on an
   air-gapped machine.

## The two injection paths

The plugin deliberately uses two different mechanisms, because the two cases
have different requirements.

| | Main session | Subagent |
| --- | --- | --- |
| Where it runs | in the browser, on the composer | on the host, on the message list |
| How often | every turn | once per lifecycle |
| Visible to the user | yes — it is real draft text | no — it is context |
| Mechanism | `inputActions.insertText` / `setDraft` | `agent/pre-step` waterfall |

### Main session — a client-side composer dock

```
browser                          host
──────────────────────────────────────────────────────────────
 panel  ──create prompt──▶  POST /api/dsh-prompt-brain/create-prompt
        ──new chat──────▶  POST /api/dsh-prompt-brain/create-binding
        ◀──session id────      │
                                │
 dock   ◀──resolve-injections─  │  (which prompts are bound to this session?)
        │  insertText(block)
        ▼
     composer draft  ══▶  user sends  ══▶  the model sees the block first
```

The dock registers in the `conversation.input.dock` seat — a session-scoped
list seat that sits next to the composer. A session-scoped slot component
receives the session's standard props, which include `useInput` (the live
`InputState`) and `inputActions` (the public edit face).

The dock asks the host which prompts are bound to this session — once, when
the session changes or the library changes. It never asks again per turn.

Whether a turn must carry a prompt is decided **in the browser**, from two
facts that both carry the host's clock:

- when the prompt last entered the context (`injectedAt`, from the binding),
- when the session's context was last folded (`lastFoldAt`).

The second one arrives as a **session projection** the plugin registers
(`prompt-brain.context`): the host folds it out of the session's durable log
and pushes it to the browser, so the browser cannot miss a fold it never saw,
not even across a reload or a reconnect. The comparison is
`lastFoldAt > injectedAt` — "the prompt left the context".

The fallback, when no projection is available (an older host), is the host's
own verdict on the binding, refreshed at every turn.

| Mode | The host asks for the prompt when |
| --- | --- |
| `main_every_turn` | always |
| `main_first_turn` | until it has been injected once |
| `main_first_and_compaction` | until it has been injected once, and again after every fold |

The answer travels with each injection (`inject: boolean`); the dock prepends
the ones it was told to carry:

- the composer is empty → `setDraft(block)`, which splits the block into
  paragraphs and leaves the caret at the end;
- the composer holds text → `insertText(block, {start: 0, end: 0, draftRev})`,
  which keeps the caret where the user left it and refuses to write when the
  draft changed underneath it.

A prompt counts as injected when the turn that carried it was **sent**, not
when the block was written into the draft: a block the user deletes before
sending never entered the context, and the host must not record it. The dock
therefore remembers the blocks it wrote and marks them when the composer
leaves the `plain` phase; the mark route answers with the host's clock, so
both sides compare timestamps that mean the same thing.

The dock never adds a turn, never touches the message log and never runs on
the host. When the user deletes a block, the dock notices the difference
between the previous and the current draft and asks whether to unbind.

### Subagents — a host-side lifecycle hook

```
agent/created (source: startup | resume)
        │
        ▼
 resolveSubagentInjections(child, parent)   ── the child session id, the
        │                                     parent session id, or "*"
        ▼
 agent/pre-step  ── prepend the block to the first user message
        │
        ▼
 later turns ── nothing (the binding is already injected)

 context folded (compaction/end)
        │
        ▼
 agent/pre-step  ── one short pointer back, not the whole prompt
```

The hook adds **no extra round**: the text is prepended to the messages that
already enter the step, so the turn still belongs to the parent agent.

Lifecycle events:

| Event | Effect |
| --- | --- |
| `agent/created` with source `startup` / `resume` | the prompt is injected once |
| `agent/created` with source `compact` | one short re-anchor note |
| `session/event` with `compaction/end` | one short re-anchor note |
| `agent/disposed` | prompts with `archive_policy = on_task_end` are archived |

A subagent binding targets one of three session ids: the child session itself
(that one child only), the parent session (every child of that parent), or
`*` (every subagent in the deployment).

## Data model

```
$DSH_HOME/storages/prompt-brain/brain.db
```

| Table | Columns |
| --- | --- |
| `prompts` | `id`, `title`, `content`, `tags`, `status`, `scope`, `inject_mode`, `created_at`, `updated_at` |
| `bindings` | `id`, `prompt_id`, `session_id`, `scope`, `inject_mode`, `active`, `created_at`, `updated_at`, `injected_at`, `lifecycle`, `archive_policy` |

`inject_mode` is one of `main_every_turn`, `main_first_turn`,
`main_first_and_compaction` (the default for a main session) and
`subagent_lifecycle`.
| `audit` | `id`, `prompt_id`, `action`, `actor`, `reason`, `session_id`, `detail`, `created_at` |
| `prompts_fts` | FTS5 virtual table over title / content / tags (trigram tokenizer) |

- WAL journalling, `synchronous = NORMAL`, `busy_timeout = 5000`, foreign keys
  on — concurrent writes wait instead of failing.
- A `schema_version` table plus forward-only migrations; an existing library
  upgrades in place.
- `prompts_fts` uses the **trigram** tokenizer, which makes Chinese substring
  search work; the price is a three-character minimum for a query.
- Status and binding changes are always mirrored into `audit`.

## Host IPC

The browser never opens the database. Every read and write goes through the
routes the host mounts on the shared `/api` channel:

```
POST /api/dsh-prompt-brain/list-prompts
POST /api/dsh-prompt-brain/get-prompt
POST /api/dsh-prompt-brain/create-prompt
POST /api/dsh-prompt-brain/update-prompt
POST /api/dsh-prompt-brain/delete-prompt
POST /api/dsh-prompt-brain/set-prompt-status
POST /api/dsh-prompt-brain/create-binding
POST /api/dsh-prompt-brain/remove-binding
POST /api/dsh-prompt-brain/remove-bindings
POST /api/dsh-prompt-brain/set-bindings-active
POST /api/dsh-prompt-brain/list-bindings
POST /api/dsh-prompt-brain/resolve-injections
POST /api/dsh-prompt-brain/mark-injected
POST /api/dsh-prompt-brain/audit
POST /api/dsh-prompt-brain/export
POST /api/dsh-prompt-brain/import
POST /api/dsh-prompt-brain/stats
```

Every route answers with the same envelope:

```jsonc
{ "ok": true,  "value": { /* … */ } }
{ "ok": false, "error": { "code": "prompt-brain/not-found", "message": "…" } }
```

`test/ipc.test.mjs` compares the route literals in `src/client/api.ts` with
the routes the host registers, in both directions, so a rename on one side
fails the build instead of failing in the panel.

## Module map

```
src/
├── host/                 the host half — node builtins only at runtime
│   ├── index.ts          plugin entry: open the database, register everything
│   ├── db.ts             schema, WAL, FTS5, migrations
│   ├── store.ts          repository layer (prompts / bindings / audit)
│   ├── ipc.ts            the /api/dsh-prompt-brain/* routes
│   ├── tools.ts          the three model-facing tools
│   ├── subagent.ts       the subagent lifecycle injection
│   ├── schema.ts         a JSON Schema subset plus argument validation
│   └── paths.ts          $DSH_HOME/storages/prompt-brain
├── client/               the browser half
│   ├── index.tsx         register the sidebar tab type and the composer dock
│   ├── panel.tsx         the prompt library panel
│   ├── dock.tsx          the visible per-turn prepending
│   ├── api.ts            the Host IPC client
│   ├── bus.ts            panel ↔ dock change notification
│   ├── i18n.ts           the built-in Chinese/English copy
│   └── styles.ts         the panel styles
└── shared/
    ├── protocol.ts       the wire protocol and the prompt block text
    └── injection.ts      the pure "should this turn prepend?" decision
```

`src/shared/injection.ts` holds the whole per-turn decision as a pure
function, so the interesting behaviour is unit-testable without a browser:

```ts
decideInjection(
  { previousDraft, draft, phase },
  injections,
  suppressed,
) → { text, injections, removed }
```

The panel and the dock talk to each other through a tiny version counter
(`src/client/bus.ts`): every mutation bumps it, and the dock re-resolves the
bindings when it changes.

## The session projection

| Key | Value | Meaning |
| --- | --- | --- |
| `prompt-brain.context` | `{folds: number, lastFoldAt: number}` | how often the session's context was folded, and when |

The fold is a surface replacement — the `user/message` that carries
`surfaceOp: {op: 'replace'}`. The compaction events around it are log-only,
and `compaction/end` also fires for an attempt that replaced nothing, so the
surface operation is the only honest signal.

## Zero runtime dependencies

A plugin installed in a profile **cannot resolve `@deepseek-ai/*` packages at
runtime** — the profile's `node_modules` only carries a handful of unrelated
packages, and the harness injects its own services through the plugin context.

So:

- every `@deepseek-ai/*` import in the host half is an `import type`, which
  the bundler erases;
- `defineTool` from `@deepseek-ai/dsh-tools` is **not** used — the schema
  handling it would provide is reproduced in `src/host/schema.ts`;
- `zod`, which the session projection needs for its state schema, is
  **bundled** rather than declared as a dependency — the tarball has to
  install on a machine without a registry;
- the client bundle's only external is `react`, which the harness resolves at
  runtime.

The built host bundle therefore imports nothing but `node:*` builtins, and the
published tarball installs and runs with no registry access.

## Tools

| Tool | Arguments | Result |
| --- | --- | --- |
| `share_prompt_to_subagents` | `title`, `content`, `target_scope?`, `archive_policy?`, `tags?` | `{ prompt_id, title, scope, target, inject_mode, archive_policy }` |
| `archive_prompt` | `prompt_id`, `reason?` | `{ prompt_id, archived, title }` |
| `list_prompt_library` | `query?`, `scope?`, `include_archived?` | `{ prompts: [...] }` |

`target_scope` is `subagents` (every child of the caller), `all` (every
subagent in the deployment, bound to the `*` target) or `self` (the calling
agent, bound as a main-session prompt). Every call writes an audit record
with its actor.

## Testing

```bash
npm test
```

43 tests across six files:

| File | Covers |
| --- | --- |
| `test/host.test.mjs` | survival across a restart, FTS5 search, multi-session isolation, unbinding, pausing, scope separation, export/import |
| `test/tools.test.mjs` | the three tools, their refusals, and their audit records |
| `test/subagent.test.mjs` | first turn, no repeat, another parent, resume, the fold note, the main-session guard, auto-archiving |
| `test/injection.test.mjs` | the pure per-turn decision |
| `test/ipc.test.mjs` | the client↔host route contract and the response envelope |
| `test/apply.test.mjs` | the plugin entry point: the database opens, the routes mount, the tools and the lifecycle listeners register |
