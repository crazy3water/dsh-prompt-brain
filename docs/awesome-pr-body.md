# PR body — copy this into the PR

> One file is the whole submission: `data/plugins/crazy3water__dsh-prompt-brain.yml`.
> The two READMEs are generated — do not edit them by hand.

---

**Title**

```
Add dsh-prompt-brain
```

**Body**

````markdown
Adds `dsh-prompt-brain` to the list.

It is a prompt library for the DeepSeek Harness. A prompt is bound to a session;
from the next turn on the bound prompt is prepended to the draft, so it shows up as
ordinary text above the composer — visible, editable in place, and removable (the
plugin asks whether to unbind). The bound block is re-created after a context
compaction, and a prompt can be bound to several sessions at once. The main agent
can pass a prompt from the library to its subagents through one tool call.

- npm: `dsh-prompt-brain`
- `dsh.bundle` manifest in `package.json`, `dsh.client.platform: web`
- no runtime dependencies (host side imports only Node builtins; the browser side
  takes React from the harness)
- storefront tile: `assets/icon-180.png` in this repository
- user-facing detail: `docs/DETAIL.md` (and `docs/DETAIL.zh.md`)
````

---

## Entry file

`data/plugins/crazy3water__dsh-prompt-brain.yml`

```yaml
url: https://github.com/crazy3water/dsh-prompt-brain
name: crazy3water/dsh-prompt-brain
category: workflow
description:
  en: Bind prompts to sessions: the bound prompt is prepended to the draft on every turn, stays visible and editable above the composer, and comes back after a context compaction.
  zh: 把提示词绑定到会话：每一轮它都被前置到草稿里，就在输入框上方，看得见、改得动，上下文压缩后自己回来。
icon: https://raw.githubusercontent.com/crazy3water/dsh-prompt-brain/main/assets/icon-180.png
```

## Checklist before opening the PR

- [ ] Repository is public and older than 1 day (created 2026-12-09 → passes after
      2026-12-10 23:10 +08:00).
- [ ] Repository has the [`dsh-plugin`](https://github.com/topics/dsh-plugin) topic
      (Settings → Topics).
- [ ] `assets/icon-180.png` is committed and reachable at the `raw.githubusercontent.com`
      URL above.
- [ ] `npm view dsh-prompt-brain dist-tags.latest dist.tarball` shows the published
      version and the tarball downloads (a brand-new package name is not installable
      the moment `npm publish` returns).
- [ ] Only `data/plugins/crazy3water__dsh-prompt-brain.yml` is added — no README edits.
