#!/usr/bin/env node
/**
 * Render the plugin's own UI in a headless browser and save store screenshots.
 *
 * The plugin market shows AppStore-style screenshots, and the listing rules
 * want them declared in the repository itself (`screenshots.json`). The panel
 * in these pictures is the real React component from `src/client/panel.tsx`
 * — only the host answers are mocked, because the host half of the plugin
 * needs a running profile.
 *
 * Run: node scripts/screenshot.mjs
 */
import { chromium } from 'playwright'
import { build } from 'esbuild'
import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findChromium } from './lib/chromium.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** The prompts the mocked host answers with. */
const PROMPTS = [
  {
    id: 'p-rules',
    title: 'House rules',
    content:
      'Answer in Chinese. Cite every claim as file:line. Never invent an API — read the source first.',
    tags: ['rules', 'style'],
    status: 'active',
    scope: 'main',
    injectMode: 'main_first_and_compaction',
    createdAt: 1765000000000,
    updatedAt: 1765000000000,
    bindings: [
      {
        id: 1,
        promptId: 'p-rules',
        sessionId: 's-7f3a',
        scope: 'main',
        injectMode: 'main_first_and_compaction',
        active: true,
        createdAt: 1765000000000,
        updatedAt: 1765000000000,
        injectedAt: 1765000000000,
        lifecycle: 'first',
      },
      {
        id: 2,
        promptId: 'p-rules',
        sessionId: 's-91cd',
        scope: 'main',
        injectMode: 'main_first_and_compaction',
        active: true,
        createdAt: 1765000000000,
        updatedAt: 1765000000000,
        injectedAt: 1765000000000,
        lifecycle: 'compaction',
      },
    ],
  },
  {
    id: 'p-review',
    title: 'Review checklist',
    content:
      'Before answering: read the file, list the edge cases, then propose the smallest patch that works.',
    tags: ['review'],
    status: 'active',
    scope: 'main',
    injectMode: 'main_every_turn',
    createdAt: 1765000000000,
    updatedAt: 1765000000000,
    bindings: [
      {
        id: 3,
        promptId: 'p-review',
        sessionId: 's-2b8e',
        scope: 'main',
        injectMode: 'main_every_turn',
        active: true,
        createdAt: 1765000000000,
        updatedAt: 1765000000000,
        injectedAt: 1765000000000,
        lifecycle: 'every_turn',
      },
    ],
  },
  {
    id: 'p-handoff',
    title: 'Subagent handoff',
    content:
      'Report what you changed, what you verified, and what you deliberately left alone.',
    tags: ['subagent'],
    status: 'active',
    scope: 'subagent',
    injectMode: 'subagent_lifecycle',
    createdAt: 1765000000000,
    updatedAt: 1765000000000,
    bindings: [],
  },
]

/** What every mocked host route answers with. */
const MOCK = {
  state: { enabled: true, prompts: PROMPTS.length, bindings: 3 },
  stats: { prompts: PROMPTS.length, bindings: 3, audit: 12 },
  'list-prompts': { prompts: PROMPTS },
  'list-bindings': { bindings: PROMPTS.flatMap((prompt) => prompt.bindings) },
  'resolve-injections': { injections: [] },
  audit: { entries: [] },
}

/** The harness look the panel is drawn into. */
const THEME = `
  :root {
    --dsh-fg: #1b1d21;
    --dsh-border: rgba(27, 29, 33, 0.16);
    --dsh-card-bg: rgba(27, 29, 33, 0.03);
    --dsh-chip-bg: rgba(27, 29, 33, 0.07);
    --dsh-input-bg: #ffffff;
    --dsh-button-bg: #ffffff;
    --dsh-button-hover-bg: rgba(27, 29, 33, 0.07);
    --dsh-accent: #3b6fe0;
    --dsh-danger: #d04040;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: #ffffff;
    color: var(--dsh-fg);
    font: 13px/1.55 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto,
      "Helvetica Neue", Arial, "PingFang SC", "Microsoft YaHei", sans-serif;
  }
  .frame {
    width: 380px;
    border-left: 1px solid var(--dsh-border);
    background: #ffffff;
  }
  .tabbar {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 9px 12px;
    border-bottom: 1px solid var(--dsh-border);
    font-weight: 600;
  }
  .tabbar .dot {
    width: 9px;
    height: 9px;
    border-radius: 3px;
    background: var(--dsh-accent);
  }
  .composer {
    width: 560px;
    padding: 18px;
  }
  .composer h2 {
    margin: 0 0 12px;
    font-size: 14px;
  }
  .composer textarea {
    width: 100%;
    min-height: 150px;
    padding: 10px 12px;
    border: 1px solid var(--dsh-border);
    border-radius: 10px;
    background: var(--dsh-input-bg);
    color: inherit;
    font: inherit;
    line-height: 1.6;
    resize: none;
  }
  .composer .row {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 10px;
  }
  .composer .send {
    padding: 5px 14px;
    border-radius: 8px;
    border: 1px solid var(--dsh-accent);
    background: var(--dsh-accent);
    color: #ffffff;
    font: inherit;
  }
  .composer .hint {
    margin-top: 10px;
    font-size: 11px;
    opacity: 0.62;
  }
`

/** The page that hosts the prompt library panel. */
const PANEL_PAGE = `<!doctype html>
<html>
  <head><meta charset="utf-8" /><style>${THEME}</style></head>
  <body>
    <div class="frame">
      <div class="tabbar"><span class="dot"></span>Prompt library</div>
      <div id="root"></div>
    </div>
    <script src="/react.js"></script>
    <script src="/react-dom.js"></script>
    <script src="/bundle.js"></script>
    <script>
      PB.installStyles()
      const mounted = {
        subscribe() { return () => {} },
        getSnapshot() { return 's-7f3a' },
      }
      const sessions = {
        list: {
          subscribe() { return () => {} },
          getSnapshot() {
            // The same object every time: a fresh one would make
            // useSyncExternalStore re-render forever.
            return sessionList
          },
        },
      }
      const sessionList = {
        ids: ['s-7f3a', 's-91cd', 's-2b8e'],
        byId: {
          's-7f3a': { id: 's-7f3a', displayTitle: 'Refactor the parser', origin: 'main' },
          's-91cd': { id: 's-91cd', displayTitle: 'Write the release notes', origin: 'main' },
          's-2b8e': { id: 's-2b8e', displayTitle: 'Audit the audit trail', origin: 'main' },
        },
      }
      PB.setClientContext({
        get(name) {
          if (name === 'sidebarRight') return { mounted }
          if (name === 'sessions') return sessions
          return undefined
        },
        logger: { info() {}, warn() {}, error() {} },
      })
      ReactDOM.createRoot(document.getElementById('root')).render(
        React.createElement(PB.PromptBrainPanel, { sessionId: 's-7f3a' }),
      )
    </script>
  </body>
</html>`

/** The page that shows the visible prompt block inside a composer. */
const COMPOSER_PAGE = `<!doctype html>
<html>
  <head><meta charset="utf-8" /><style>${THEME}</style></head>
  <body>
    <div class="composer">
      <h2>Session · Refactor the parser</h2>
      <textarea id="draft" spellcheck="false"></textarea>
      <div class="row"><button class="send" type="button">Send</button></div>
      <div class="hint">
        The bound prompt is plain draft text: visible above, editable, and
        removable — the plugin never hides it.
      </div>
    </div>
    <script src="/react.js"></script>
    <script src="/bundle.js"></script>
    <script>
      const block = PB.buildPromptBlock(
        'House rules',
        'Answer in Chinese. Cite every claim as file:line. Never invent an API — read the source first.',
      )
      document.getElementById('draft').value =
        block + '\\n继续把剩下的测试补完。'
    </script>
  </body>
</html>`

/** Bundle the real client components for the browser. */
async function bundleClient() {
  const result = await build({
    stdin: {
      contents: `
        export { PromptBrainPanel } from './src/client/panel.tsx'
        export { setClientContext } from './src/client/context.ts'
        export { installStyles } from './src/client/styles.ts'
        export { buildPromptBlock } from './src/shared/protocol.ts'
      `,
      resolveDir: root,
      loader: 'tsx',
    },
    bundle: true,
    format: 'iife',
    globalName: 'PB',
    platform: 'browser',
    jsx: 'transform',
    jsxFactory: 'window.React.createElement',
    jsxFragment: 'window.React.Fragment',
    write: false,
    logLevel: 'warning',
    plugins: [
      {
        name: 'react-from-window',
        setup(plugin) {
          plugin.onResolve({ filter: /^react$/ }, () => ({
            path: 'react',
            namespace: 'pb-window',
          }))
          plugin.onLoad({ filter: /.*/, namespace: 'pb-window' }, () => ({
            contents: 'module.exports = window.React',
            loader: 'js',
          }))
        },
      },
    ],
  })
  return result.outputFiles[0].text
}

/** Answer every host route with the mocked data. */
async function mockHost(page) {
  page.on('pageerror', (error) => {
    console.error(`[dsh-prompt-brain] page error: ${error.message}`)
  })
  page.on('console', (message) => {
    if (message.type() === 'error') {
      console.error(`[dsh-prompt-brain] console: ${message.text()}`)
    }
  })
  await page.route('**/api/dsh-prompt-brain/**', async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop()
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, value: MOCK[name] ?? {} }),
    })
  })
}

const bundle = await bundleClient()
const react = await readFile(
  resolve(root, 'node_modules/react/umd/react.production.min.js'),
  'utf8',
)
const reactDom = await readFile(
  resolve(root, 'node_modules/react-dom/umd/react-dom.production.min.js'),
  'utf8',
)

const files = {
  '/': { type: 'text/html; charset=utf-8', content: PANEL_PAGE },
  '/composer': { type: 'text/html; charset=utf-8', content: COMPOSER_PAGE },
  '/bundle.js': { type: 'text/javascript; charset=utf-8', content: bundle },
  '/react.js': { type: 'text/javascript; charset=utf-8', content: react },
  '/react-dom.js': { type: 'text/javascript; charset=utf-8', content: reactDom },
}

const server = createServer((request, response) => {
  const file = files[(request.url ?? '/').split('?')[0]]
  if (!file) {
    response.writeHead(404)
    response.end('not found')
    return
  }
  response.writeHead(200, { 'content-type': file.type })
  response.end(file.content)
})
await new Promise((done) => server.listen(0, '127.0.0.1', done))
const { port } = server.address()

const browser = await chromium.launch({ executablePath: await findChromium() })
const shots = []
try {
  const context = await browser.newContext({
    viewport: { width: 380, height: 460 },
    deviceScaleFactor: 2,
    locale: 'en-US',
  })

  // 1. The prompt library.
  const panel = await context.newPage()
  await mockHost(panel)
  await panel.goto(`http://127.0.0.1:${port}/`)
  await panel.waitForSelector('.dsh-pb-card', { timeout: 15000 })
  await panel.waitForTimeout(300)
  const library = resolve(root, 'assets/screenshot-library.png')
  await panel.screenshot({ path: library })
  shots.push(library)

  // 2. The editor form, filled in as a user would fill it.
  await panel.getByRole('button', { name: 'New prompt' }).click()
  await panel.waitForSelector('.dsh-pb-editor')
  const fields = panel.locator('.dsh-pb-editor input, .dsh-pb-editor textarea')
  await fields.nth(0).fill('Review checklist')
  await fields.nth(1).fill(
    'Before answering: read the file, list the edge cases, then propose the smallest patch that works.',
  )
  await fields.nth(2).fill('review, quality')
  await panel.evaluate(() => {
    const active = document.activeElement
    if (active instanceof HTMLElement) active.blur()
  })
  await panel.setViewportSize({ width: 380, height: 560 })
  await panel.waitForTimeout(200)
  const editor = resolve(root, 'assets/screenshot-editor.png')
  await panel.screenshot({ path: editor })
  shots.push(editor)
  await panel.close()

  // 3. The visible prompt block inside a composer.
  const composer = await context.newPage()
  await composer.setViewportSize({ width: 620, height: 330 })
  await composer.goto(`http://127.0.0.1:${port}/composer`)
  await composer.waitForSelector('#draft')
  await composer.waitForTimeout(200)
  const block = resolve(root, 'assets/screenshot-composer.png')
  await composer.screenshot({ path: block })
  shots.push(block)
  await composer.close()
} finally {
  await browser.close()
  server.close()
}

await writeFile(
  resolve(root, 'screenshots.json'),
  `${JSON.stringify(
    shots.map((file) => `assets/${file.split('/').pop()}`),
    null,
    2,
  )}\n`,
)

for (const file of shots) {
  console.log(`[dsh-prompt-brain] wrote ${file}`)
}
console.log('[dsh-prompt-brain] wrote screenshots.json')
