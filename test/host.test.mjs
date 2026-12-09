/**
 * Host-half tests: the SQLite library, the IPC bridge and the prompt tools.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

// The bundle exports the plugin surface plus the pieces the tests need.
const { openDatabase, PromptStore, registerIpcRoutes, InjectionPolicy } =
  await import('../lib/index.js')

/** Create an isolated database in a temporary directory. */
function withStore(run) {
  const directory = mkdtempSync(join(tmpdir(), 'prompt-brain-'))
  const database = openDatabase({ path: join(directory, 'brain.db') })
  const store = new PromptStore(database.db)
  try {
    run(store, database, directory)
  } finally {
    database.close()
    rmSync(directory, { recursive: true, force: true })
  }
}

/** A minimal host context that records what the plugin registers. */
function fakeContext() {
  const routes = new Map()
  const tools = []
  const listeners = []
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
    on(event, handler, options) {
      listeners.push({ event, handler, options })
      return () => {}
    },
  }
  return { ctx, routes, tools, listeners }
}

/** Call a registered route and return the decoded envelope. */
async function call(routes, name, body) {
  const route = routes.get(`/api/dsh-prompt-brain/${name}`)
  assert.ok(route, `route ${name} is not registered`)
  const response = await route.fetch(
    new Request('http://localhost/api/dsh-prompt-brain/' + name, {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    }),
  )
  return response.json()
}

test('the library survives a reopen', () => {
  const directory = mkdtempSync(join(tmpdir(), 'prompt-brain-'))
  const path = join(directory, 'brain.db')
  try {
    const first = openDatabase({ path })
    const store = new PromptStore(first.db)
    store.createPrompt({ title: 'Kept', content: 'body' })
    first.close()

    const second = openDatabase({ path })
    const reopened = new PromptStore(second.db)
    assert.equal(reopened.listPrompts().length, 1)
    assert.equal(reopened.listPrompts()[0].title, 'Kept')
    second.close()
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('full text search finds prompts by title, content and tag', () => {
  withStore((store) => {
    store.createPrompt({ title: 'Release notes', content: 'ship the plugin', tags: ['docs'] })
    store.createPrompt({ title: 'Other', content: 'nothing here', tags: ['misc'] })

    assert.equal(store.listPrompts({ query: 'Release' }).length, 1)
    assert.equal(store.listPrompts({ query: 'plugin' }).length, 1)
    assert.equal(store.listPrompts({ query: 'docs' }).length, 1)
    assert.equal(store.listPrompts({ query: 'nothing-matches' }).length, 0)
  })
})

test('a prompt binds to several sessions and only those sessions are injected', () => {
  withStore((store) => {
    const prompt = store.createPrompt({ title: 'Shared', content: 'body' })
    store.createBinding({ promptId: prompt.id, sessionId: 'A', scope: 'main' })
    store.createBinding({ promptId: prompt.id, sessionId: 'B', scope: 'main' })

    assert.equal(store.resolveInjections('A', 'main').length, 1)
    assert.equal(store.resolveInjections('B', 'main').length, 1)
    assert.equal(store.resolveInjections('C', 'main').length, 0)
  })
})

test('removing a binding stops the injection right away', () => {
  withStore((store) => {
    const prompt = store.createPrompt({ title: 'Shared', content: 'body' })
    store.createBinding({ promptId: prompt.id, sessionId: 'A', scope: 'main' })
    store.removeBinding({ promptId: prompt.id, sessionId: 'A', scope: 'main' })
    assert.equal(store.resolveInjections('A', 'main').length, 0)
  })
})

test('pausing a prompt keeps its bindings but stops the injection', () => {
  withStore((store) => {
    const prompt = store.createPrompt({ title: 'Shared', content: 'body' })
    store.createBinding({ promptId: prompt.id, sessionId: 'A', scope: 'main' })
    store.setPromptStatus(prompt.id, 'paused', { actor: 'user' })

    assert.equal(store.resolveInjections('A', 'main').length, 0)
    assert.equal(store.listBindings({ promptId: prompt.id }).length, 1)
  })
})

test('the main and the subagent scope never mix', () => {
  withStore((store) => {
    const main = store.createPrompt({ title: 'Main', scope: 'main' })
    const sub = store.createPrompt({
      title: 'Sub',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })
    store.createBinding({ promptId: main.id, sessionId: 'S1', scope: 'main' })
    store.createBinding({
      promptId: sub.id,
      sessionId: 'S1',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })

    assert.equal(store.resolveInjections('S1', 'main').length, 1)
    assert.equal(store.resolveInjections('S1', 'main')[0].prompt.title, 'Main')
    assert.equal(store.resolveSubagentInjections('S1', undefined).length, 1)
    assert.equal(store.resolveSubagentInjections('S1', undefined)[0].prompt.title, 'Sub')
  })
})

test('a subagent binding reaches the child, the parent and every agent', () => {
  withStore((store) => {
    const prompt = store.createPrompt({
      title: 'Shared',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })
    store.createBinding({
      promptId: prompt.id,
      sessionId: 'parent-1',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })

    assert.equal(store.resolveSubagentInjections('child-1', 'parent-1').length, 1)
    assert.equal(store.resolveSubagentInjections('child-2', 'parent-2').length, 0)
  })
})

test('the injection remembers that it already happened', () => {
  withStore((store) => {
    const prompt = store.createPrompt({ title: 'Once', content: 'body' })
    const binding = store.createBinding({ promptId: prompt.id, sessionId: 'A' })

    assert.equal(store.resolveInjections('A', 'main')[0].binding.injectedAt, null)
    store.markInjected(binding.id, 'first')
    assert.notEqual(store.resolveInjections('A', 'main')[0].binding.injectedAt, null)
  })
})

test('archiving a prompt deactivates its bindings and keeps the audit trail', () => {
  withStore((store) => {
    const prompt = store.createPrompt({ title: 'Doomed' })
    store.createBinding({ promptId: prompt.id, sessionId: 'A' })
    store.setPromptStatus(prompt.id, 'archived', { actor: 'subagent', reason: 'task ended' })

    assert.equal(store.resolveInjections('A', 'main').length, 0)
    assert.equal(store.getPrompt(prompt.id).status, 'archived')
    const audit = store.listAudit({ promptId: prompt.id })
    assert.ok(audit.some((entry) => entry.action === 'prompt.archive'))
    assert.ok(audit.some((entry) => entry.actor === 'subagent'))
  })
})

test('the snapshot round-trips through export and import', () => {
  withStore((store) => {
    const prompt = store.createPrompt({ title: 'Exported', tags: ['x'] })
    store.createBinding({ promptId: prompt.id, sessionId: 'A' })
    const snapshot = store.exportSnapshot()

    const directory = mkdtempSync(join(tmpdir(), 'prompt-brain-'))
    try {
      const other = openDatabase({ path: join(directory, 'brain.db') })
      const target = new PromptStore(other.db)
      const imported = target.importSnapshot(snapshot)
      assert.equal(imported.prompts, 1)
      assert.equal(target.resolveInjections('A', 'main').length, 1)
      other.close()
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })
})

test('the ipc bridge answers on the documented routes', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'prompt-brain-'))
  try {
    const database = openDatabase({ path: join(directory, 'brain.db') })
    const store = new PromptStore(database.db)
    const { ctx, routes } = fakeContext()
    registerIpcRoutes(ctx, store, new InjectionPolicy())

    const created = await call(routes, 'create-prompt', {
      title: 'Through the route',
      content: 'body',
      tags: ['a'],
    })
    assert.equal(created.ok, true)
    const id = created.value.prompt.id

    const listed = await call(routes, 'list-prompts', {})
    assert.equal(listed.value.prompts.length, 1)

    const searched = await call(routes, 'list-prompts', { query: 'route' })
    assert.equal(searched.value.prompts.length, 1)

    const bound = await call(routes, 'create-binding', {
      promptId: id,
      sessionId: 'A',
      scope: 'main',
    })
    assert.equal(bound.ok, true)

    const resolved = await call(routes, 'resolve-injections', {
      sessionId: 'A',
      scope: 'main',
    })
    assert.equal(resolved.value.injections.length, 1)
    assert.equal(resolved.value.injections[0].title, 'Through the route')
    assert.equal(typeof resolved.value.injections[0].bindingId, 'number')

    const removed = await call(routes, 'remove-binding', {
      promptId: id,
      sessionId: 'A',
      scope: 'main',
    })
    assert.equal(removed.ok, true)

    const after = await call(routes, 'resolve-injections', {
      sessionId: 'A',
      scope: 'main',
    })
    assert.equal(after.value.injections.length, 0)

    const missing = await call(routes, 'get-prompt', { id: 'nope' })
    assert.equal(missing.ok, false)
    assert.equal(missing.error.code, 'prompt-brain/not-found')

    database.close()
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
