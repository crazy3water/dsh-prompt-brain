# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **A third injection policy** — `main_first_and_compaction`, the new default
  for a main session: the prompt enters the context in the first turn and
  again in the first turn after the context was folded. The host owns the
  decision (it is the only side that knows when a compaction happened) and
  answers per injection with `inject: boolean`. Existing bindings keep the
  policy they were created with.
- **A kill switch** — `enabled: false` in the profile's `cordis.patch.yml`
  registers nothing at all: no routes, no tools, no listeners, no database.

### Fixed

- The sidebar pane stayed empty because the panel entry handed the slot
  framework a hook factory where it expects an observable source, and because
  the plugin read a service it had not injected.
- The plugin no longer queries the library during a main session's turn, and
  every listener it installs can no longer break an agent's step.

## [0.1.0] — 2026-12-09

The first release: a prompt library for the DeepSeek Harness.

### Added

- **Sidebar prompt library** — create, edit, delete, tag, full-text search
  (SQLite FTS5 with a trigram tokenizer), active/archived views, bound-session
  chips, scope and status badges.
- **Multi-session bindings** — one prompt bound to many sessions, with
  `inject_mode` (`main_every_turn`, `main_first_turn`, `subagent_lifecycle`),
  pause/resume, single-session unbind and batch unbind.
- **Visible per-turn prepending** — a bound prompt is prepended to the composer
  draft as a visible, editable block on every turn. Deleting the block asks
  whether to unbind (unbind by default, written to the audit trail) or keep it
  (the block returns with the next turn).
- **Main → subagent channel** — the `share_prompt_to_subagents` tool parks a
  prompt in the library and hands it to subagents; a subagent receives it once,
  in its first turn.
- **Subagent lifecycle injection** — first-turn injection, one pointer-back
  after a context fold, a fresh injection when a subagent is resumed, and
  automatic archiving when the task ends (`archive_policy: "on_task_end"`).
- **`archive_prompt` and `list_prompt_library` tools** — with audit records for
  every call.
- **SQLite persistence** — `prompts`, `bindings`, `audit` and `prompts_fts` in
  WAL mode with a 5 s busy timeout, forward-only `schema_version` migrations,
  and `export` / `import` IPC routes.
- **Zero runtime dependencies** — the host half imports only Node builtins and
  the browser half gets React from the harness, so a published tarball installs
  and runs with no registry access.

[Unreleased]: https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain/releases/tag/v0.1.0
