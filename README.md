<p align="center">
  <img src="assets/logo.svg" width="112" alt="Prompt Brain logo" />
</p>

<h1 align="center">Prompt Brain</h1>

<p align="center">
  <strong>Treat prompts as assets: manage them in a sidebar, bind them to sessions, and let them show up — visibly — at the start of every turn.</strong>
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
  <img alt="types" src="https://img.shields.io/badge/typescript-strict-3178c6?style=flat-square" />
  <img alt="tests" src="https://img.shields.io/badge/tests-40%20passing-22c55e?style=flat-square" />
</p>

<p align="center">
  <b>One sentence:</b> binding a prompt to a main session prepends it visibly on every turn; binding it to a subagent injects it once in the first turn plus a lifecycle note; the buttons only create and remove the relation, they never trigger a turn.
</p>

---

## Table of Contents

- [Why](#why)
- [Features](#features)
- [Install](#install)
- [Usage](#usage)
  - [Main session — bind once, automatic afterwards](#main-session--bind-once-automatic-afterwards)
  - [Subagents — the main agent hands the prompt over](#subagents--the-main-agent-hands-the-prompt-over)
- [Tools](#tools)
- [How it works](#how-it-works)
- [Data model](#data-model)
- [Configuration](#configuration)
- [Architecture](#architecture)
- [Development](#development)
- [Distribution](#distribution)
- [FAQ](#faq)
- [Contributing](#contributing)
- [License](#license)

---

## Why

A prompt you paste into a chat box is gone the moment the context is compacted.
A prompt you keep in your head never reaches the agent. A prompt you put in a
system prompt is invisible: the user cannot see it, cannot correct it, and
cannot tell whether it is even there.

**Prompt Brain** takes the third road. A bound prompt is a *visible block in
the composer*:

```
┌───────────────────────────────────────────────────────────┐
│  【提示词块 · House rules】                                │
│  Always answer in Chinese. Never invent API endpoints.    │
│  ─────────────────────────────────────────────────────    │
│  What did we decide about the retry policy?               │
└───────────────────────────────────────────────────────────┘
```

It is plain draft text. The user reads it, edits it, deletes it. It survives
compression because it is re-created on every turn, and it needs no plugin
priority, no `agent/pre-step` hook and no change to the harness core.

## Features

| # | Capability | What it does | Where |
|---|---|---|---|
| ① | **Prompt library in the sidebar** | Create, edit, delete, tag, full-text search (FTS5), active/archived views, bound-session chips, scope and status badges | `src/client/panel.tsx` |
| ② | **Multi-session bindings** | One prompt → many sessions. Pause/resume, unbind one session, unbind all. `inject_mode` keeps the main and subagent paths apart | `src/host/store.ts` |
| ③ | **Visible per-turn prepending** | Once bound, every turn starts with the prompt block in the composer. Delete the block and the plugin asks whether to unbind | `src/client/dock.tsx` |
| ④ | **Main → subagent channel** | The main agent parks a prompt in the library and hands it to its subagents; the subagent receives it **once**, in its first turn | `src/host/tools.ts` |
| ⑤ | **Lifecycle injection & archiving** | First turn, one pointer-back after a context fold, a fresh injection on resume, automatic archiving when the task ends | `src/host/subagent.ts` |
| ⑥ | **SQLite persistence & IPC** | `prompts` / `bindings` / `audit` / `prompts_fts` in WAL mode, versioned migrations, export & import, the browser never touches the file | `src/host/db.ts`, `src/host/ipc.ts` |

## Install

### From npm

```bash
dsh plugin --profile web add dsh-prompt-brain
```

Then restart the profile. The **Prompt library** tab appears in the right
sidebar.

### Offline / air-gapped (no registry access)

The published package has **no runtime dependencies** — the host half imports
only Node builtins and the browser half gets React from the harness itself. So
you can move a single tarball into an air-gapped network:

```bash
# on a machine with npm access — either pull the published package
npm pack dsh-prompt-brain        # → dsh-prompt-brain-0.1.0.tgz

# …or build it from a clone
git clone https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain.git
cd dsh-prompt-brain && npm install && npm pack

# on the air-gapped machine
dsh plugin --profile web add ./dsh-prompt-brain-0.1.0.tgz
```

The tarball already contains the built `lib/` and `client/` bundles, so
nothing is downloaded and nothing is compiled during the install. The harness
installs plugins with `pnpm`, and the profile disables automatic peer
installation, so nothing else is pulled in either.

### From source

```bash
git clone https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain.git
cd dsh-prompt-brain
npm install
npm run build
dsh plugin --profile web add /absolute/path/to/dsh-prompt-brain
```

> Installing straight from a Git checkout runs `prepare`, which needs the
> dev dependencies (esbuild) — so a Git install wants a registry. The tarball
> route above does not.

## Usage

### Main session — bind once, automatic afterwards

1. Open the **Prompt library** tab and press **New prompt**. Fill in the
   title, the body, tags, the scope (main session / subagent) and the
   injection mode.
2. Press **New chat**. The plugin creates a session, binds the prompt to it
   and opens it — the composer already carries `【提示词块 · Title】`.
3. From now on **every turn** starts with that block. There is no button to
   press. The block is ordinary text: edit it in place.
4. Delete the block and the plugin asks *"The bound prompt was removed. Unbind
   it?"* — **Unbind** (the default, written to the audit trail) or **Keep**
   (the block returns with the next turn).

| Injection mode | Behaviour | Fits |
| --- | --- | --- |
| `main_every_turn` *(default)* | prepended on every turn | strongest against context compaction |
| `main_first_turn` | prepended once | saves tokens, short sessions |
| `subagent_lifecycle` | first turn plus a lifecycle note | subagents |

### Subagents — the main agent hands the prompt over

The main agent calls a tool:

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

## Tools

| Tool | Arguments | Result |
| --- | --- | --- |
| `share_prompt_to_subagents` | `title`, `content`, `target_scope?`, `archive_policy?`, `tags?` | `{ prompt_id, title, scope, target, inject_mode, archive_policy }` |
| `archive_prompt` | `prompt_id`, `reason?` | `{ prompt_id, archived, title }` |
| `list_prompt_library` | `query?`, `scope?`, `include_archived?` | `{ prompts: [...] }` |

Every call is written to the audit trail with its actor and its reason.

## How it works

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

The dock registers in the `conversation.input.dock` seat, watches the
composer's draft revision and prepends the missing blocks through the public
`inputActions.insertText` / `setDraft` face. It never adds a turn, never
touches the message log, and never runs on the host.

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

## Data model

```
$DSH_HOME/storages/prompt-brain/brain.db
```

| Table | Columns |
| --- | --- |
| `prompts` | `id`, `title`, `content`, `tags`, `status`, `scope`, `inject_mode`, `created_at`, `updated_at` |
| `bindings` | `id`, `prompt_id`, `session_id`, `scope`, `inject_mode`, `active`, `created_at`, `updated_at`, `injected_at`, `lifecycle`, `archive_policy` |
| `audit` | `id`, `prompt_id`, `action`, `actor`, `reason`, `session_id`, `detail`, `created_at` |
| `prompts_fts` | FTS5 virtual table over title / content / tags (trigram tokenizer) |

- WAL journalling and a 5 s busy timeout, so concurrent writes never deadlock.
- A `schema_version` table plus forward-only migrations; an existing library
  upgrades in place.
- `export` / `import` IPC routes back the whole library up.

## Configuration

The plugin takes an optional configuration object:

```yaml
- id: prompt-brain
  name: 'dsh-prompt-brain'
  config:
    home: /srv/dsh-home        # overrides $DSH_HOME
    databasePath: /var/lib/prompt-brain.db   # overrides the database file
```

| Key | Default | Meaning |
| --- | --- | --- |
| `home` | `$DSH_HOME` (else `~/.dsh`) | the harness home the storage directory is derived from |
| `databasePath` | `<home>/storages/prompt-brain/brain.db` | the SQLite file |

## Architecture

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

The host half imports **only** Node builtins at runtime: a plugin installed in
a profile cannot resolve `@deepseek-ai/*`, so every such import is an
`import type` that the bundler erases. The client bundle's only external is
`react`, which the harness resolves.

## Development

```bash
npm install
npm run build       # lib/index.js + client/client.js
npm run watch       # rebuild on change
npm run typecheck   # tsc --noEmit (strict)
npm test            # build + node --test
```

The suite covers: survival across a restart, FTS5 search, isolation of
multi-session bindings, unbinding taking effect immediately, pausing keeping
the bindings, the main/subagent scopes never mixing, the tool behaviour and
the audit trail, the subagent first turn / no repeat / resume / fold note /
auto-archive, the pure decision behind the per-turn prepending, and the
client↔host route contract.

## Distribution

### npm

```bash
npm publish --access public
```

The package publishes `lib/`, `client/`, `locale/`, `assets/` and the patch
layer; the build runs from `prepack`.

> Before the first publish, replace `YOUR_GITHUB_USER` in `package.json`
> (`repository`, `bugs`, `homepage`, `funding`) with your account.

### The DeepSeek Harness market (Discover)

DSH 0.2.1+ reads **plugin market indexes** — a single JSON document in
*format 1*. Publish one that lists this plugin and users add its URL under
**Plugins → Discover → Index sources**:

```jsonc
{
  "format": 1,
  "title": { "en": "My plugin index", "zh": "我的插件索引" },
  "metadata": { "categories": [], "keywords": [], "labels": [], "sortKeys": {} },
  "plugins": [
    {
      "name": "dsh-prompt-brain",
      "title": { "en": "Prompt Brain", "zh": "提示词库" },
      "description": {
        "en": "A prompt library for the DeepSeek Harness: bind prompts to sessions and let them show up visibly on every turn.",
        "zh": "DeepSeek Harness 的提示词库：把提示词绑定到会话，让它在每一轮可见地出现在输入框里。"
      },
      "homepage": "https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain",
      "repository": { "url": "https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain" },
      "metadata": {
        "category": ["workflow", "tools"],
        "keywords": ["prompt", "prompt-library", "context", "subagent"],
        "labels": [],
        "sortKeys": {}
      },
      "versions": [
        {
          "version": "0.1.0",
          "publishTimestamp": 1794238659,
          "source": { "type": "npm" },
          "engines": { "dsh": ">=0.2.2-rc.1" }
        }
      ]
    }
  ]
}
```

The index format is validated by
[`@deepseek-ai/dsh-plugin-market-index`](https://www.npmjs.com/package/@deepseek-ai/dsh-plugin-market-index);
serve the document over http(s) and point DSH at it.

### The dshmarket app

The community list behind the [dshmarket](https://dshmarket.com) app is
curated in [`awesome-dsh-plugin/awesome-dsh-plugin`](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin).
To be listed there, open a pull request **there** with one entry — the site
and the app pick it up automatically, usually within a day. (Do not open the
pull request against the market app itself; it only ships the app.)

## FAQ

**Does the plugin change the harness core?**
No. It registers a sidebar tab type, a composer dock entry and three tools.
It does not touch `agent/pre-step` for the main session, does not project into
the system prompt and does not change plugin priorities.

**Does the main session really get the prompt on *every* turn?**
Yes. The dock re-checks the bindings whenever the library changes and
prepends whatever is missing. After a send the composer is cleared, and the
block returns with the next turn.

**What happens when the user deletes the block?**
The plugin asks *"The bound prompt was removed. Unbind it?"*. **Unbind**
(the default) removes the binding and writes an audit record; **Keep** leaves
the binding alone and the block returns with the next turn.

**Why does the host half not use `defineTool` from `@deepseek-ai/dsh-tools`?**
A plugin installed in a profile cannot resolve that package at runtime. The
schema handling it would provide is reproduced in `src/host/schema.ts`
instead, so the published package has no runtime dependency at all.

**Is the data safe to delete?**
The whole library is one SQLite file. Stop the profile, delete
`$DSH_HOME/storages/prompt-brain/brain.db`, restart.

## Contributing

Issues and pull requests are welcome — see
[the issue tracker](https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain/issues).

```bash
git clone https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain.git
cd dsh-prompt-brain
npm install
npm run typecheck && npm test
```

Please keep the host half free of runtime dependencies and add a test with
every behavioural change.

## License

[MIT](./LICENSE) © dsh-prompt-brain contributors

[English](./README.md) | [简体中文](./README.zh-CN.md)
