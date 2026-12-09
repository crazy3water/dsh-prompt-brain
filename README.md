<p align="center">
  <img src="assets/logo.svg" width="112" alt="Prompt Library logo" />
</p>

<h1 align="center">Prompt Library</h1>

<p align="center">
  <strong>Keep your prompts in a library, bind them to a session, and they show up — visibly — at the top of the composer on every turn.</strong>
</p>

<p align="center">
  <a href="README.md"><img alt="English" src="https://img.shields.io/badge/docs-English-2b6cb0?style=flat-square" /></a>
  <a href="README.zh-CN.md"><img alt="简体中文" src="https://img.shields.io/badge/docs-简体中文-2b6cb0?style=flat-square" /></a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-prompt-brain"><img alt="npm version" src="https://img.shields.io/npm/v/dsh-prompt-brain?style=flat-square&labelColor=2b6cb0" /></a>
  <a href="https://www.npmjs.com/package/dsh-prompt-brain"><img alt="npm downloads" src="https://img.shields.io/npm/dm/dsh-prompt-brain?style=flat-square&labelColor=2b6cb0" /></a>
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/badge/license-MIT-38a169?style=flat-square" /></a>
  <img alt="dsh" src="https://img.shields.io/badge/dsh-%3E%3D0.2.2--rc.1-2b6cb0?style=flat-square" />
  <img alt="node" src="https://img.shields.io/badge/node-%5E22.19%20%7C%7C%20%3E%3D24-3c873a?style=flat-square" />
  <img alt="tests" src="https://img.shields.io/badge/tests-43%20passing-22c55e?style=flat-square" />
</p>

---

## What you get

A **Prompt library** tab in the right sidebar, where every prompt you own can be
searched, tagged and bound to as many sessions as you like.

The difference to a pasted prompt: a bound prompt is re-inserted into the
composer **every single turn**, as ordinary text you can read, edit or delete.

```
┌───────────────────────────────────────────────────────────┐
│  【提示词块 · House rules】                                │
│  Always answer in Chinese. Never invent API endpoints.    │
│  ─────────────────────────────────────────────────────    │
│  What did we decide about the retry policy?               │
└───────────────────────────────────────────────────────────┘
```

- **A prompt library** — create, edit, delete, tag, search, archive.
- **Bind one prompt to many sessions** — reuse it everywhere, unbind anywhere.
- **Automatic on every turn** — bind once; never press a button again.
- **Still yours** — the block is normal draft text. Edit it, or delete it and
  the plugin will offer to unbind.
- **Survives compression** — the block is re-created each turn, so a folded
  context does not lose it.
- **Subagent hand-off** — your main agent can park a prompt in the library and
  pass it to its subagents.

## Install

### From npm

```bash
dsh plugin --profile web add dsh-prompt-brain
```

Restart the profile, then reload the page. A small **list icon** appears next
to the session title in the conversation header — click it and the **Prompt
library** opens in the right sidebar. (The sidebar's own guide page lists it
under the same name.)

### Offline / air-gapped

The plugin has **no runtime dependencies** — a single tarball is all you need:

```bash
# on a machine with npm access
npm pack dsh-prompt-brain        # → dsh-prompt-brain-0.1.0.tgz

# on the air-gapped machine
dsh plugin --profile web add ./dsh-prompt-brain-0.1.0.tgz
```

The tarball already contains the built plugin, so nothing is downloaded and
nothing is compiled while installing.

### From source

```bash
git clone https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain.git
cd dsh-prompt-brain && npm install && npm run build
dsh plugin --profile web add /absolute/path/to/dsh-prompt-brain
```

> Installing from a Git *directory* runs the build, which needs npm access.
> For an offline machine, use the tarball above.

## Use it

### 1 · Create a prompt

Click the **list icon** next to the session title to open the **Prompt
library** in the right sidebar, press **New prompt** and fill in:

| Field | Meaning |
| --- | --- |
| **Title** | The label of the block you will see in the composer |
| **Content** | The text that gets inserted |
| **Tags** | Free labels for searching, comma separated |
| **Scope** | *Main session* or *Subagent* |
| **Injection mode** | How often it is inserted — see [Injection modes](#injection-modes) |

Press **Save**. The prompt shows up in the list with its scope, mode and
status.

### 2 · Bind it to a session

Three ways, all on the prompt's row:

| Button | What it does |
| --- | --- |
| **New chat** | Creates a new session, binds the prompt to it and opens it — the block is already in the composer |
| **Bind to this session** | Binds the prompt to the session you are looking at right now |
| **＋** (session list) | Binds the prompt to any session you pick |

The row then shows a chip per bound session. Click **×** on a chip to unbind
just that one, or **Unbind all** to clear them all.

### 3 · From now on it happens by itself

Every turn of a bound session starts with the block. Nothing to click, no
setting to remember.

- **You can edit the block.** It is ordinary draft text — change a word, the
  next turn uses your wording.
- **You can delete the block.** The plugin asks *"The bound prompt was
  removed. Unbind it?"* — **Unbind** (the default) removes the binding, or
  **Keep** leaves it and the block returns with the next turn.

### 4 · Pause, archive, delete

The row's buttons do the obvious thing:

- **Pause injection** — the prompt stays in the library and keeps its
  bindings, but stops being inserted. **Resume injection** brings it back.
- **Archive** — moves the prompt to the **Archived** view and stops the
  injection for good, while the audit trail is kept. **Restore** undoes it.
- **Delete** — removes the prompt, its bindings and its audit entries.

The **Archived** view is a separate tab in the panel; archived prompts never
show up in the active list.

### 5 · Subagents

Nothing for you to click here — this part is driven by the agent.

When your main agent calls the `share_prompt_to_subagents` tool, the prompt is
stored in the library and handed to its subagents:

```jsonc
{
  "tool": "share_prompt_to_subagents",
  "arguments": {
    "title": "Review rules",
    "content": "Read the tests before the implementation …",
    "target_scope": "subagents",   // subagents | all | self
    "archive_policy": "manual"      // manual | on_task_end
  }
}
```

The subagent receives the prompt **once, in its first turn** — not on every
turn. With `archive_policy: "on_task_end"` the prompt is archived when the
task ends.

> The three tools are `share_prompt_to_subagents`, `archive_prompt` and
> `list_prompt_library`. Your agent sees them; you do not have to type them.

## Injection modes

| Mode | Behaviour | Pick it when |
| --- | --- | --- |
| **First turn + after compaction** *(default)* | inserted in the first turn, and again in the first turn after the context was folded | you want the rule to hold for the whole session without repeating it every turn |
| **Every turn** | inserted on every turn | the agent keeps ignoring the rule, and you want the strongest protection against compaction |
| **First turn only** | inserted once | the session is short and you want to save tokens |
| **Lifecycle** | inserted in the first turn of a subagent, plus one reminder after its context is folded | the prompt is meant for subagents |

The plugin knows when your context was folded, so "first turn + after
compaction" really means *the prompt is in the model's context exactly as
long as the context can hold it* — no more, no less.

## Searching

The search box covers titles, bodies and tags, and it is fast on large
libraries (SQLite FTS5).

> Chinese text is searched with a trigram index, so a query needs **at least
> three characters** to match. One or two characters will not find anything.

## Where your data lives

Everything is in one file:

```
$DSH_HOME/storages/prompt-brain/brain.db      # defaults to ~/.dsh/storages/…
```

Back it up by copying that file. Delete it to reset the plugin — the panel
comes back empty.

## Troubleshooting

**The block does not appear in my composer.**
Check that the prompt's status is *Active* (not paused or archived) and that
the session shows a binding chip. If the mode is *First turn only* and the
session already got one turn, that is expected — switch it to *Every turn*.

**The block appears only once.**
That is what *First turn only* does. Change the mode on the prompt's row.

**I deleted the block and it came back.**
You answered **Keep**. Delete it again and choose **Unbind** to drop the
binding.

**A subagent did not get the prompt.**
The prompt must be shared through the `share_prompt_to_subagents` tool, and
the subagent must be inside the target scope. Prompts bound to a *main
session* never reach subagents.

**Search finds nothing for a two-character Chinese word.**
The full-text index needs three characters. Type one more.

## Configuration

Optional — the plugin works with no configuration at all.

| Key | Default | Meaning |
| --- | --- | --- |
| `enabled` | `true` | `false` switches the plugin off completely — no routes, no tools, no listeners, no database |
| `home` | `$DSH_HOME` | the harness home the storage folder is derived from |
| `databasePath` | `<home>/storages/prompt-brain/brain.db` | the database file |

**Turning it off.** If the plugin has to be ruled out as the cause of a host
problem, set `enabled: false` in the profile's `cordis.patch.yml` and restart:

```yaml
- id: prompt-brain
  name: 'dsh-prompt-brain'
  config:
    enabled: false
```

The sidebar then shows *host off* in its status strip, and nothing the plugin
does reaches the agent loop any more.

```yaml
- id: prompt-brain
  name: 'dsh-prompt-brain'
  config:
    databasePath: /var/lib/prompt-brain.db
```

## More

- **[Architecture](docs/architecture.md)** — how the plugin works inside the
  harness, the data model, and the design decisions.
- **[Contributing](CONTRIBUTING.md)** — development, publishing to npm, and
  how to get the plugin listed in the DSH market and in dshmarket.
- **[Changelog](CHANGELOG.md)**

## License

[MIT](./LICENSE) © dsh-prompt-brain contributors

[English](./README.md) | [简体中文](./README.zh-CN.md)
