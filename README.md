<p align="center">
  <img src="assets/logo.svg" width="112" alt="Prompt Library logo" />
</p>

<h1 align="center">Prompt Library</h1>

<p align="center">
  <strong>Bind a prompt to a session and it shows up — visibly, editably — at the top of the composer on every turn that needs it.</strong>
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
  <img alt="dependencies" src="https://img.shields.io/badge/runtime%20deps-0-38a169?style=flat-square" />
  <img alt="tests" src="https://img.shields.io/badge/tests-70%20passing-22c55e?style=flat-square" />
</p>

<p align="center">
  <img src="assets/screenshot-library.png" width="250" alt="The prompt library in the right sidebar" />
  <img src="assets/screenshot-editor.png" width="250" alt="Creating a prompt" />
  <img src="assets/screenshot-composer.png" width="390" alt="A bound prompt in the composer" />
</p>

---

## Why this and not another prompt library

There are a lot of plugins that store prompts. They fall into three shapes,
and this one is deliberately none of them:

| | **Inserters** | **System-prompt injectors** | **Prompt Library** |
|---|---|---|---|
| How a prompt gets there | you click it into the draft | automatically, into the system prompt | you bind it once; every turn carries it |
| Can you see it | yes — but only after you clicked | **no** | **yes, right in the composer** |
| Can you change it | yes | **no** (you must edit the source) | **yes, edit the draft text** |
| After a context compaction | you click again | depends on the plugin | **it comes back on its own** |
| Many sessions at once | one click each | one setting each | **one prompt, many sessions** |

So the promise is short:

> **Bind it once. It is there every turn, in front of you, and it survives compression.**

### The four things this plugin does that the others do not

1. **Visible, editable, deletable.** The prompt is ordinary text in your
   composer, not a projection into the harness' system prompt. You can correct
   it mid-session. Delete it and the plugin asks whether to unbind it — the
   answer is written to the audit trail.
2. **It comes back after a compaction.** The default policy puts the block in
   the first turn and again in the first turn after the context was folded —
   the rule is in the model's context exactly as long as the context can hold
   it, without repeating itself every turn.
3. **One prompt, many sessions.** Prompts are bound, not toggled: reuse a
   house rule across every project you open, unbind one session, or unbind
   them all at once.
4. **Your subagents get it too.** The main agent parks a prompt in the library
   and hands it to its subagents with one tool call. A subagent receives it
   once in its first turn, gets one short pointer back after its context is
   folded, and the prompt is archived when the task ends.

Plus the boring things that matter in production: everything stays on your
machine (SQLite + FTS5), **zero runtime dependencies** (one tarball works on
an air-gapped machine), and every bind, inject and unbind is written to an
audit log.

## What you get

A **Prompt Library** tab in the right sidebar, where every prompt you own can
be searched, tagged and bound to as many sessions as you like.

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
- **Automatic** — bind once; never press a button again.
- **Still yours** — the block is normal draft text. Edit it, or delete it and
  the plugin will offer to unbind.
- **Survives compression** — the block is re-created after a fold.
- **Subagent hand-off** — your main agent can park a prompt in the library and
  pass it to its subagents.

## Install

### From npm

```bash
dsh plugin --profile web add dsh-prompt-brain
```

Then restart the profile, reload the page, and press the **list icon** next to
the session title to open the library in the right sidebar.

### Offline / air-gapped

The published package has **no runtime dependencies** — the host half imports
only Node builtins and the browser half gets React from the harness itself. So
you can move a single tarball into an air-gapped network:

```bash
# on a machine with npm access
npm pack dsh-prompt-brain        # → dsh-prompt-brain-0.1.0.tgz

# on the air-gapped machine
dsh plugin --profile web add ./dsh-prompt-brain-0.1.0.tgz
```

The tarball already contains the built `lib/` and `client/` bundles, so
nothing is downloaded and nothing is compiled while installing. npm still
*probes* the registry for the plugin's optional peer dependencies, so on a
machine with no registry at all the install takes about a minute before it
settles — it still succeeds, and it still installs nothing else.

### From source

```bash
git clone https://github.com/crazy3water/dsh-prompt-brain.git
cd dsh-prompt-brain && npm install && npm run build
dsh plugin --profile web add /absolute/path/to/dsh-prompt-brain
```

> Installing from a Git *directory* runs the build, which needs npm access.
> For an offline machine, use the tarball above.

## Use it

### 1 · Create a prompt

Press the **list icon** next to the session title to open the **Prompt
Library** in the right sidebar, press **New prompt** and fill in:

| Field | What it is |
| --- | --- |
| **Title** | the name of the rule, shown in the block and in the sidebar |
| **Body** | the text itself — this is what the agent reads |
| **Tags** | comma separated, for searching |
| **Scope** | *main session* or *subagent* |
| **Injection mode** | how often it enters the context — see below |

### 2 · Bind it

Each prompt has three ways to reach a session:

| Button | What it does |
| --- | --- |
| **New chat** | creates a session, binds the prompt to it and opens it — the block is already in the composer |
| **Bind to this session** | binds the prompt to the session you are looking at |
| **＋** | binds the prompt to any other session of yours |

Bound sessions show up as chips under the prompt; each chip can be unbound on
its own, and there is a button to unbind them all.

### 3 · Let it work

From now on the prompt is in the composer on every turn that needs it. You do
not press anything.

- **Edit it** — it is ordinary draft text, change it like any other text.
- **Delete it** — the plugin asks *"The bound prompt was removed. Unbind
  it?"*. **Unbind** (the default, written to the audit trail) or **Keep** (the
  block returns with the next turn).
- **Pause it** — the binding stays, the injection stops. Resume brings it back.

### 4 · Subagents

Your main agent can hand a prompt to its subagents with one tool call:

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

The tool answers with a `prompt_id`. The subagent's **first** turn carries the
prompt; later turns do not repeat it; a subagent outside the scope gets
nothing. With `archive_policy: "on_task_end"` the prompt is archived when the
task ends.

Two more tools are available: `archive_prompt(prompt_id, reason)` and
`list_prompt_library(query?, scope?, include_archived?)`.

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

One file, on your machine:

```
$DSH_HOME/storages/prompt-brain/brain.db
```

Back it up by copying it. Export the whole library (prompts, bindings, audit)
from the panel if you want a readable snapshot.

## Troubleshooting

**The library tab does not appear.** Restart the profile and reload the page.
If the status strip says *host off*, the host half of the plugin is not
running — set `enabled: false` and back, or check `logs/dsh-web.log` for lines
starting with `prompt-brain:`.

**Nothing appears in the composer.** Check that the prompt is *active* (not
paused or archived) and that the session is bound — the chips under the prompt
show the bindings.

**The block appears in every turn although you picked "first turn + after
compaction".** Open the prompt's editor and check the injection mode; an old
binding keeps the policy it was created with.

**The plugin does not load.** Cordis refuses a plugin whose log shows
`cannot get property "…" without inject` — that is a missing service in the
plugin's own list, not something you can fix from here. Report it with the
line from `logs/dsh-web.log`.

## Configuration

```yaml
- id: prompt-brain
  name: 'dsh-prompt-brain'
  config:
    enabled: false        # switch the whole plugin off
    home: /srv/dsh-home   # override $DSH_HOME
```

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

## More

- [Architecture and internals](./docs/architecture.md)
- [Market analysis and positioning](./docs/market.md)
- [Contributing](./CONTRIBUTING.md)
- [Changelog](./CHANGELOG.md)

## License

[MIT](./LICENSE) © dsh-prompt-brain contributors

[English](./README.md) | [简体中文](./README.zh-CN.md)
