/**
 * Call one registered route and return the decoded envelope.
 */
async function call(routes, name, body) {
  const route = routes.get(`${API_BASE}/${name}`)
  assert.ok(route, `route ${name} is not registered`)
  const response = await route.fetch(
    new Request('http://localhost' + API_BASE + '/' + name, {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    }),
  )
  return response.json()
}

/**
 * The client/host contract.
 *
 * The browser half names its routes as string literals; the host half
 * registers them. A renamed route on one side would only show up at runtime
 * as a 404 in the panel, so the two lists are compared here.
 */
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const {
  openDatabase,
  PromptStore,
  registerIpcRoutes,
  InjectionPolicy,
  API_BASE,
  INJECT_MODES,
} = await import('../lib/index.js')

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** A minimal host context that records the registered routes. */
function fakeContext() {
  const routes = new Map()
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
  }
  return { ctx, routes }
}

/** The route names the client asks for. */
function clientRoutes() {
  const source = readFileSync(join(root, 'src/client/api.ts'), 'utf8')
  const names = new Set()
  for (const match of source.matchAll(/post<[^>]*>\(\s*'([^']+)'/g)) {
    names.add(match[1])
  }
  for (const match of source.matchAll(/post\(\s*'([^']+)'/g)) {
    names.add(match[1])
  }
  return names
}

/** The route names the host registers. */
function hostRoutes(routes) {
  const names = new Set()
  for (const path of routes.keys()) {
    assert.ok(path.startsWith(`${API_BASE}/`), `unexpected route path ${path}`)
    names.add(path.slice(API_BASE.length + 1))
  }
  return names
}

test('every route the client calls is registered by the host', () => {
  const { ctx, routes } = fakeContext()
  const directory = mkdtempSync(join(tmpdir(), 'prompt-brain-'))
  const database = openDatabase({ path: join(directory, 'brain.db') })
  try {
    registerIpcRoutes(ctx, new PromptStore(database.db), new InjectionPolicy())
    const wanted = clientRoutes()
    const registered = hostRoutes(routes)
    assert.ok(wanted.size >= 15, `expected many client routes, found ${wanted.size}`)
    for (const name of wanted) {
      assert.ok(registered.has(name), `the client calls "${name}" but the host does not register it`)
    }
    for (const name of registered) {
      assert.ok(wanted.has(name), `the host registers "${name}" but no client calls it`)
    }
  } finally {
    database.close()
    rmSync(directory, { recursive: true, force: true })
  }
})

test('a route answers with the uniform envelope', async () => {
  const { ctx, routes } = fakeContext()
  const directory = mkdtempSync(join(tmpdir(), 'prompt-brain-'))
  const database = openDatabase({ path: join(directory, 'brain.db') })
  try {
    registerIpcRoutes(ctx, new PromptStore(database.db), new InjectionPolicy())
    const route = routes.get(`${API_BASE}/create-prompt`)
    const response = await route.fetch(
      new Request('http://localhost' + API_BASE + '/create-prompt', {
        method: 'POST',
        body: JSON.stringify({ title: 'Contract', content: 'body' }),
      }),
    )
    const envelope = await response.json()
    assert.equal(envelope.ok, true)
    assert.equal(envelope.value.prompt.title, 'Contract')
    assert.equal(envelope.value.prompt.bindings.length, 0)
  } finally {
    database.close()
    rmSync(directory, { recursive: true, force: true })
  }
})

test('a bad request answers with an error envelope', async () => {
  const { ctx, routes } = fakeContext()
  const directory = mkdtempSync(join(tmpdir(), 'prompt-brain-'))
  const database = openDatabase({ path: join(directory, 'brain.db') })
  try {
    registerIpcRoutes(ctx, new PromptStore(database.db), new InjectionPolicy())
    const route = routes.get(`${API_BASE}/create-prompt`)
    const response = await route.fetch(
      new Request('http://localhost' + API_BASE + '/create-prompt', {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    )
    const envelope = await response.json()
    assert.equal(envelope.ok, false)
    assert.equal(envelope.error.code, 'prompt-brain/bad-request')
    assert.equal(response.status, 400)
  } finally {
    database.close()
    rmSync(directory, { recursive: true, force: true })
  }
})

test('the injected block travels through the wire unchanged', async () => {
  const { ctx, routes } = fakeContext()
  const directory = mkdtempSync(join(tmpdir(), 'prompt-brain-'))
  const database = openDatabase({ path: join(directory, 'brain.db') })
  try {
    const store = new PromptStore(database.db)
    registerIpcRoutes(ctx, store, new InjectionPolicy())
    const prompt = store.createPrompt({
      title: 'House rules',
      content: 'Always answer in Chinese.',
    })
    store.createBinding({ promptId: prompt.id, sessionId: 'S1', scope: 'main' })

    const route = routes.get(`${API_BASE}/resolve-injections`)
    const response = await route.fetch(
      new Request('http://localhost' + API_BASE + '/resolve-injections', {
        method: 'POST',
        body: JSON.stringify({ sessionId: 'S1', scope: 'main' }),
      }),
    )
    const envelope = await response.json()
    assert.equal(envelope.ok, true)
    assert.equal(envelope.value.injections.length, 1)
    const injection = envelope.value.injections[0]
    assert.equal(injection.title, 'House rules')
    assert.equal(injection.content, 'Always answer in Chinese.')
    assert.equal(injection.injectMode, 'main_first_and_compaction')
    assert.equal(injection.alreadyInjected, false)
    assert.equal(typeof injection.bindingId, 'number')
    // The host says whether this turn must carry the block.
    assert.equal(injection.inject, true)
  } finally {
    database.close()
    rmSync(directory, { recursive: true, force: true })
  }
})

test('the turn carries the prompt again exactly when the context lost it', async () => {
  // The whole point of the "first turn + after a compression" mode: the
  // prompt is in the context as long as the context can hold it.
  const { ctx, routes } = fakeContext()
  const directory = mkdtempSync(join(tmpdir(), 'prompt-brain-'))
  const database = openDatabase({ path: join(directory, 'brain.db') })
  const policy = new InjectionPolicy()
  try {
    const store = new PromptStore(database.db)
    registerIpcRoutes(ctx, store, policy)
    const prompt = store.createPrompt({
      title: 'House rules',
      content: 'Always answer in Chinese.',
      injectMode: 'main_first_and_compaction',
    })
    const binding = store.createBinding({
      promptId: prompt.id,
      sessionId: 'S1',
      scope: 'main',
      injectMode: 'main_first_and_compaction',
    })

    const ask = async () => {
      const route = routes.get(`${API_BASE}/resolve-injections`)
      const response = await route.fetch(
        new Request('http://localhost' + API_BASE + '/resolve-injections', {
          method: 'POST',
          body: JSON.stringify({ sessionId: 'S1', scope: 'main' }),
        }),
      )
      const envelope = await response.json()
      return envelope.value.injections[0]
    }

    // The first turn carries it.
    assert.equal((await ask()).inject, true)

    // The prompt is in the context now: the next turn does not repeat it.
    store.markInjected(binding.id, 'first')
    assert.equal((await ask()).inject, false)

    // The context was folded: the prompt is gone, the next turn carries it.
    policy.recordCompaction('S1', Date.now() + 1000)
    assert.equal((await ask()).inject, true)
  } finally {
    database.close()
    rmSync(directory, { recursive: true, force: true })
  }
})

test('every injection mode survives the round trip', async () => {
  // A mode the route's validator does not know comes back as the DEFAULT —
  // which is exactly how a chosen strategy silently changed. Every mode on
  // the shared list has to come back as itself.
  const { ctx, routes } = fakeContext()
  const directory = mkdtempSync(join(tmpdir(), 'prompt-brain-'))
  const database = openDatabase({ path: join(directory, 'brain.db') })
  try {
    registerIpcRoutes(ctx, new PromptStore(database.db), new InjectionPolicy())
    for (const mode of INJECT_MODES) {
      const created = await call(routes, 'create-prompt', {
        title: `Mode ${mode}`,
        content: 'body',
        injectMode: mode,
      })
      assert.equal(created.value.prompt.injectMode, mode, `${mode} did not survive create`)

      const updated = await call(routes, 'update-prompt', {
        id: created.value.prompt.id,
        injectMode: mode,
      })
      assert.equal(updated.value.prompt.injectMode, mode, `${mode} did not survive update`)
    }
  } finally {
    database.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
