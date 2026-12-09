# Contributing

Thanks for helping out. This file covers the development workflow and how to
publish the plugin — for installation and daily use, see the
[README](README.md).

## Development

```bash
git clone https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain.git
cd dsh-prompt-brain
npm install

npm run build       # lib/index.js + client/client.js
npm run watch       # rebuild on change
npm run typecheck   # tsc --noEmit (strict)
npm test            # build + node --test
```

The plugin has two halves that are bundled separately:

| Half | Entry | Output | Runtime dependencies |
| --- | --- | --- | --- |
| Host | `src/host/index.ts` | `lib/index.js` | Node builtins only |
| Browser | `src/client/index.tsx` | `client/client.js` | `react` (provided by the harness) |

**Keep the host half free of runtime dependencies.** A plugin installed in a
profile cannot resolve `@deepseek-ai/*` packages, so every such import must be
`import type` — the bundler erases it. If you need a harness type, import it
with `import type`; if you need its *behaviour*, implement it locally (see
`src/host/schema.ts`, which replaces `defineTool`).

Please add a test with every behavioural change. The suite has to stay green
and the type checker has to stay clean.

## Publishing to npm

```bash
npm publish --access public
```

`prepack` builds `lib/` and `client/`, so the tarball always ships the
compiled plugin. Before the first publish, replace `YOUR_GITHUB_USER` in
`package.json` (`repository`, `bugs`, `homepage`, `funding`) with your
account, and make sure the version in `package.json` and the
[CHANGELOG](CHANGELOG.md) agree.

The npm name `dsh-prompt-brain` must still be free — check with
`npm view dsh-prompt-brain` before the first publish.

## Getting the plugin listed

There are two independent catalogs. Listing in one does not list you in the
other.

### 1 · The DSH market (Discover)

DSH 0.2.1+ reads **plugin market indexes** — a single JSON document in
*format 1*. Publish one that lists this plugin; users then add its URL under
**Plugins → Discover → Index sources**.

```jsonc
{
  "format": 1,
  "title": { "en": "My plugin index", "zh": "我的插件索引" },
  "metadata": { "categories": [], "keywords": [], "labels": [], "sortKeys": {} },
  "plugins": [
    {
      "name": "dsh-prompt-brain",
      "title": { "en": "Prompt Library", "zh": "提示词库" },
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

Validate the document before publishing it:

```ts
import { parseMarketIndex } from '@deepseek-ai/dsh-plugin-market-index'
const index = parseMarketIndex(JSON.parse(document), 'https://example.com/index.json')
```

`parseMarketIndex` throws a `MarketIndexError` carrying the JSON path of the
first violated rule. The format is documented in
[`@deepseek-ai/dsh-plugin-market-index`](https://www.npmjs.com/package/@deepseek-ai/dsh-plugin-market-index).

The community index — the one most users add — is served from npm as
`dsh-plugin-catalog`:
`https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json`.

### 2 · The dshmarket app

The [dshmarket](https://dshmarket.com) app installs from the curated
`awesome-dsh-plugin` registry. To be listed there, open a pull request in
[`awesome-dsh-plugin/awesome-dsh-plugin`](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)
with one entry — the site and the app pick it up automatically, usually
within a day.

> Do **not** open the pull request against the market app repository
> (`dsh-market/dsh-market`); it ships the app, not the catalog.

## Releasing

1. Update `CHANGELOG.md` and the version in `package.json`.
2. `npm test && npm run typecheck`
3. `npm publish --access public`
4. Tag the release: `git tag -a v0.1.0 -m "v0.1.0" && git push --tags`
5. Update the version entries in any market index you publish, so the new
   release becomes the default version.

## Reporting a problem

Open an issue at
[the issue tracker](https://github.com/YOUR_GITHUB_USER/dsh-prompt-brain/issues)
with:

- the DSH version (`dsh --version`) and the Node version;
- what you expected and what happened;
- the relevant part of the plugin log, if any.

For a prompt that does not appear in a composer, the two most useful facts are
the prompt's status and the injection mode — both are visible on the prompt's
row in the panel.
