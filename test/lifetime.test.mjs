/**
 * Lifetime tests.
 *
 * The tool registry and the session-projection registry are services of their
 * own: a registration made through them belongs to the *service*, not to the
 * plugin, and therefore survives the plugin's unload unless the plugin
 * releases it by hand. These tests hold the plugin to that.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

const { apply } = await import('../lib/index.js')

/**
 * A host context that records everything the plugin registers.
 *
 * The registries behave like the real ones: `tools.register` and
 * `sessionProjections.register` hand back a disposer that takes the
 * registration out again, and the plugin has to call it.
 */
function fakeContext() {
  const tools = new Map()
  const routes = new Map()
  const projections = new Map()
  const listeners = new Map()
  const effects = []
  const ctx = {
    effect(execute, label = 'anonymous') {
      const disposer = execute()
      effects.push({ label, disposer })
      return () => {
        if (typeof disposer === 'function') return disposer()
      }
    },
    logger: { info() {}, warn() {}, error() {} },
    on(event, handler, options) {
      const list = listeners.get(event) ?? []
      list.push({ handler, options })
      listeners.set(event, list)
      return () => {}
    },
    connection: {
      fetch: {
        register(options) {
          routes.set(options.path, options)
          return () => routes.delete(options.path)
        },
      },
    },
    tools: {
      register(definition) {
        tools.set(definition.name, definition)
        return () => tools.delete(definition.name)
      },
    },
    sessionProjections: {
      async register(definition) {
        projections.set(definition.key, definition)
        return {
          stateOf: () => ({}),
          readerFor: () => () => ({}),
          async dispose() {
            projections.delete(definition.key)
          },
        }
      },
    },
  }
  return { ctx, tools, routes, projections, listeners, effects }
}

/** Run the plugin against a throw-away database. */
async function withPlugin(configure, run) {
  const directory = mkdtempSync(join(tmpdir(), 'prompt-brain-'))
  const host = fakeContext()
  try {
    await apply(host.ctx, {
      databasePath: join(directory, 'brain.db'),
      ...configure,
    })
    await run(host)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

/** Run the disposer of the plugin's own lifetime effect. */
async function unload(effects) {
  const lifetime = effects.find((entry) => entry.label === 'prompt-brain: lifetime')
  assert.ok(lifetime, 'the plugin must own a lifetime effect')
  await lifetime.disposer()
}

test('the plugin registers the tools and the projection', async () => {
  await withPlugin({}, ({ tools, projections, routes }) => {
    assert.equal(tools.size, 3, 'the three prompt tools must be registered')
    assert.ok(tools.has('share_prompt_to_subagents'))
    assert.ok(tools.has('archive_prompt'))
    assert.ok(tools.has('list_prompt_library'))
    assert.equal(projections.size, 1, 'the context projection must be registered')
    assert.equal(routes.size, 19, 'the ipc bridge must answer on its routes')
  })
})

test('unloading the plugin takes the tools and the projection out again', async () => {
  // Without this the tools would stay in the schema of every request and the
  // projection would keep folding sessions for a plugin that is gone.
  await withPlugin({}, async ({ tools, projections, effects }) => {
    await unload(effects)
    assert.equal(tools.size, 0, 'the tools must not outlive the plugin')
    assert.equal(projections.size, 0, 'the projection must not outlive the plugin')
  })
})

test('the kill switch registers nothing at all', async () => {
  await withPlugin({ enabled: false }, ({ tools, projections, routes, effects }) => {
    assert.equal(tools.size, 0)
    assert.equal(projections.size, 0)
    assert.equal(routes.size, 0)
    assert.equal(effects.length, 0, 'a disabled plugin owns no effect')
  })
})
