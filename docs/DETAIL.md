# Prompt Brain

Bind a prompt to a session once, and it is there every turn — visible in the
composer, editable in place, and re-created after the context is folded.

![Prompt Brain icon](../assets/icon-180.png)

## What it does

| | |
|---|---|
| **A prompt library** | Create, edit, delete, tag, search and archive prompts in a right-sidebar tab. |
| **One prompt, many sessions** | Bind a prompt to as many sessions as you like; unbind one session or all of them. |
| **Visible and editable** | The bound prompt is ordinary draft text above the composer — correct it mid-session instead of editing a hidden source. |
| **Survives compression** | After a context compaction the block is re-created, so a house rule does not quietly disappear. |
| **Subagent hand-off** | The main agent can park a prompt in the library and pass it to its subagents with one tool call. |

## How to use it

1. Press the list icon next to the session title to open the **Prompt library**.
2. Press **New prompt**, give it a title, a body and (optionally) tags, then
   press **Bind to this session**.
3. From the next turn on, the prompt sits above the composer. Edit it there —
   it is your text, not a projection into the system prompt.

![The prompt library panel](../assets/screenshot-library.png)

The bound prompt is plain draft text — the picture below is what the composer
looks like from the next turn on:

![The bound prompt inside the composer](../assets/screenshot-composer.png)

## Injection modes

Each prompt picks one mode, so the same library can hold a permanent house rule
and a one-off instruction:

- **Every turn** — the block is prepended on every turn.
- **First turn only** — the block is prepended once, at the start of the session.
- **First turn + after compaction** — the default: the block is prepended at
  the start and again after the context is folded, and nowhere in between.
- **Lifecycle** — the block is scoped to a task and archived when the task ends.

## Where your data lives

Everything stays on your machine: prompts, bindings and an audit trail of every
bind, inject and unbind are stored in a local SQLite database with FTS5 search.
The plugin has **zero runtime dependencies** — the host half imports only Node
builtins and the browser half takes React from the harness itself — so one
tarball works on an air-gapped machine.

## Limits worth knowing

- A prompt is bound to a session, not to a project; there is no inheritance
  between sessions.
- The block is prepended to the draft. It cannot express "insert this in the
  middle of the message".
- Deleting a prompt also deletes its bindings and the audit entries that
  reference it.

## Read more

- [README.md](../README.md) — installation, tools and the full behaviour list.
- [architecture.md](architecture.md) — how the host and browser halves talk.
