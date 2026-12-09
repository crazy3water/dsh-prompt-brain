/**
 * The plugin entry point.
 *
 * `apply()` is what the harness calls when it loads the plugin, so this file
 * exercises that exact path: the database is opened, the IPC routes are
 * mounted, the tools are registered and the lifecycle listeners are attached.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

const { apply, name, inject, API_BASE, resolveDatabasePath } = await import(
  '../lib/index.js'
)

/** A host context that records everything the plugin registers. */
function fakeContext() {
  const routes = new Map()
  const tools = []
  const listeners = []
  const projections = []
  const ctx = {
    effect(execute) {
      const disposer = execute()
      return () => {
        if (typeof disposer === 'function') disposer()
      }
    },
    logger: { info() {}, warn() {}, error() {} },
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
        tools.push(definition)
        return () => {}
      },
    },
    sessionProjections: {
      async register(definition) {
        projections.push(definition)
        return { stateOf: () => undefined, dispose: async () => {} }
      },
    },
    on(event, handler, options) {
      listeners.push({ event, handler, options })
      return () => {}
    },
  }
  return { ctx, routes, tools, listeners, projections }
}

test('the plugin announces its identity and the services it needs', () => {
  assert.equal(name, 'dsh-prompt-brain')
  // `sessionProjections` has to be named: cordis refuses a direct read of a
  // service that is not injected into the plugin's context.
  assert.deepEqual(inject, ['connection', 'tools', 'sessionProjections'])
})

test('apply() opens the library and mounts everything', async () => {
  const { ctx, routes, tools, listeners, projections } = fakeContext()
  const directory = mkdtempSync(join(tmpdir(), 'prompt-brain-'))
  const path = join(directory, 'brain.db')
  try {
    await apply(ctx, { databasePath: path })

    // The database is created where the configuration says.
    assert.ok(existsSync(path), 'the database file was not created')

    // Every IPC route is mounted under the plugin's prefix.
    assert.equal(routes.size, 19)
    // The session projection the browser subscribes to.
    assert.equal(projections.length, 1)
    assert.equal(projections[0].key, 'prompt-brain.context')
    for (const route of routes.keys()) {
      assert.ok(route.startsWith(`${API_BASE}/`), `unexpected route ${route}`)
    }
    for (const route of [
      'list-prompts',
      'create-prompt',
      'create-binding',
      'resolve-injections',
      'mark-injected',
      'export',
      'import',
    ]) {
      assert.ok(routes.has(`${API_BASE}/${route}`), `route ${route} is missing`)
    }

    // The three model-facing tools are registered.
    assert.deepEqual(
      tools.map((tool) => tool.name).sort(),
      ['archive_prompt', 'list_prompt_library', 'share_prompt_to_subagents'],
    )

    // The lifecycle listeners are attached.
    const events = listeners.map((listener) => listener.event)
    assert.ok(events.includes('agent/created'))
    assert.ok(events.includes('agent/pre-step'))
    assert.ok(events.includes('agent/disposed'))
    assert.ok(events.includes('session/event'))
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('the default database path follows the harness home', () => {
  assert.equal(
    resolveDatabasePath({ home: '/srv/dsh' }),
    '/srv/dsh/storages/prompt-brain/brain.db',
  )
  assert.equal(
    resolveDatabasePath({ databasePath: '/var/lib/prompt-brain.db' }),
    '/var/lib/prompt-brain.db',
  )
})

test('the plugin registers nothing when it is switched off', async () => {
  // `enabled: false` is the switch to reach for when the plugin has to be
  // ruled out as the cause of a host problem: no routes, no tools, no
  // listeners, no database.
  const { ctx, routes, tools, listeners } = fakeContext()
  const directory = mkdtempSync(join(tmpdir(), 'prompt-brain-'))
  const path = join(directory, 'brain.db')
  try {
    await apply(ctx, { enabled: false, databasePath: path })
    assert.equal(routes.size, 0, 'no route may be mounted')
    assert.equal(tools.length, 0, 'no tool may be registered')
    assert.equal(listeners.length, 0, 'no listener may be attached')
    assert.equal(existsSync(path), false, 'no database may be created')
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
