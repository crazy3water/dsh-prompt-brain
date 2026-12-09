/**
 * Client-half render tests.
 *
 * The panel is a React component that renders inside the harness' slot
 * machinery. A throw during its first render leaves the sidebar pane empty,
 * and the browser console is not reachable from anywhere else — so the render
 * is exercised here, in Node, against a stub context.
 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const React = require('react')
const { renderToString } = require('react-dom/server')

/**
 * Bundle the client modules into one Node module.
 *
 * One bundle means one instance of the module registry, so the context the
 * test installs is the context the components read.
 */
async function loadClient() {
  const result = await build({
    stdin: {
      contents: [
        "export { setClientContext } from './src/client/context.ts'",
        "export { PromptBrainPanel } from './src/client/panel.tsx'",
        "export { PromptBrainDock } from './src/client/dock.tsx'",
        "export { PromptBrainHeaderButton } from './src/client/header-button.tsx'",
        "export { assertInjectFace, panelInjectFace, headerInjectFace } from './src/client/inject.ts'",
      ].join('\n'),
      resolveDir: root,
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    external: ['react', 'react-dom', 'react-dom/server', 'react/jsx-runtime'],
    logLevel: 'silent',
  })
  const code = result.outputFiles[0].text
  const module = { exports: {} }
  const factory = new Function('require', 'module', 'exports', code)
  factory(require, module, module.exports)
  return module.exports
}

/** A client context with nothing in it — the worst case the panel must survive. */
function emptyContext() {
  return {
    get: () => undefined,
    sessions: undefined,
    logger: { info() {}, warn() {}, error() {} },
  }
}

test('the panel renders with an empty host context', async () => {
  const client = await loadClient()
  client.setClientContext(emptyContext())

  const html = renderToString(React.createElement(client.PromptBrainPanel, {}))
  assert.match(html, /dsh-pb-search/, 'the search box is missing')
  assert.match(html, /dsh-pb-toolbar/, 'the toolbar is missing')
  assert.ok(
    html.includes('新建提示词') || html.includes('New prompt'),
    'the new button is missing',
  )
})

test('the panel renders with a session id', async () => {
  const client = await loadClient()
  client.setClientContext(emptyContext())

  const html = renderToString(
    React.createElement(client.PromptBrainPanel, { sessionId: 'session-1' }),
  )
  assert.match(html, /dsh-pb-root/)
})

test('the dock renders without a session', async () => {
  const client = await loadClient()
  client.setClientContext(emptyContext())

  const html = renderToString(
    React.createElement(client.PromptBrainDock, {
      session: { sessionId: 'session-1' },
      input: {
        draft: '',
        attachmentIds: [],
        draftRev: 0,
        phase: 'plain',
        occurrences: [],
        queue: { 'next-turn': [] },
      },
      sessionId: 'session-1',
      inputActions: {
        insertQuote: () => true,
        captureInsertion: () => ({ start: 0, end: 0, draftRev: 0 }),
        insertText: () => true,
        setDraft: () => {},
        persistDraft: () => {},
        addAttachments: () => true,
        removeAttachment: () => {},
        pruneAttachments: () => {},
        submit: () => {},
      },
    }),
  )
  // The dock shows nothing until the user removes a block.
  assert.equal(html, '')
})

test('the header button renders', async () => {
  const client = await loadClient()
  const html = renderToString(
    React.createElement(client.PromptBrainHeaderButton, {
      sessionId: 'session-1',
      open: () => {},
      t: (key) => key,
    }),
  )
  assert.match(html, /dsh-pb-headerButton/)
})

/**
 * The rule the slot framework applies to an entry's inject face.
 *
 * Copied from `dsh-client-ui-renderer`'s `bindInjectSources`: every member of
 * an entry's `hooks` compartment is an OBSERVABLE SOURCE, because the
 * framework binds it with `source.subscribe(fn)` / `source.getSnapshot()`.
 * A hook FACTORY belongs to a child slot declaration instead.
 */
function bindInjectSources(face) {
  const sources = face.hooks
  if (sources === undefined) return face
  for (const [name, source] of Object.entries(sources)) {
    if (
      typeof source.subscribe !== 'function' ||
      typeof source.getSnapshot !== 'function'
    ) {
      throw new Error(`${name} is not an observable source`)
    }
  }
  return face
}

test('the panel inject face survives the framework binding', async () => {
  const client = await loadClient()
  bindInjectSources(client.panelInjectFace())
  bindInjectSources(client.headerInjectFace(() => {}))
})

test('an inject face with a hook factory is refused', async () => {
  const client = await loadClient()
  // The shape that used to blank the sidebar pane: a factory where the
  // framework expects an observable source.
  assert.throws(
    () =>
      client.assertInjectFace(
        { hooks: { tabInfo: (_standard, hook) => hook } },
        'panel',
      ),
    /not an observable source/,
  )
})
