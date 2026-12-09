/**
 * Subagent lifecycle tests.
 *
 * The contract: first turn gets the prompt, later turns do not, a folded
 * context gets one short pointer back, and a resumed subagent is a new
 * lifecycle that gets the prompt again.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

const { openDatabase, PromptStore, registerSubagentLifecycle, InjectionPolicy } =
  await import('../lib/index.js')

/** A host context that records the listeners the plugin installs. */
function fakeContext() {
  const listeners = new Map()
  const ctx = {
    effect(execute) {
      const disposer = execute()
      return () => {
        if (typeof disposer === 'function') disposer()
      }
    },
    logger: { info() {}, warn() {}, error() {} },
    on(event, handler, options) {
      const list = listeners.get(event) ?? []
      list.push({ handler, options })
      listeners.set(event, list)
      return () => {}
    },
  }
  return { ctx, listeners }
}

/** A temporary store plus the lifecycle hooks. */
async function withLifecycle(run) {
  const directory = mkdtempSync(join(tmpdir(), 'prompt-brain-'))
  const database = openDatabase({ path: join(directory, 'brain.db') })
  const store = new PromptStore(database.db)
  const { ctx, listeners } = fakeContext()
  const policy = new InjectionPolicy()
  registerSubagentLifecycle(ctx, store, policy)
  try {
    await run({ store, listeners })
  } finally {
    database.close()
    rmSync(directory, { recursive: true, force: true })
  }
}

/** A subagent agent object. */
function subagentAgent(id, parentSession) {
  return {
    id,
    session: { header: { origin: 'subagent', parentSession } },
  }
}

/** A main-session agent object. */
function mainAgent(id) {
  return { id, session: { header: { origin: 'main' } } }
}

/** Fire one `agent/created` event. */
async function created(listeners, agent, source) {
  for (const entry of listeners.get('agent/created') ?? []) {
    await entry.handler({ agent, source })
  }
}

/** Fire one `agent/pre-step` event and return the resulting messages. */
async function preStep(listeners, agent, messages) {
  let result
  for (const entry of listeners.get('agent/pre-step') ?? []) {
    result = await entry.handler(
      {
        agent,
        messages,
        turn: 1,
        step: 1,
        signal: new AbortController().signal,
        modelSelection: {},
      },
      async () => ({ kind: 'enter', messages }),
    )
  }
  return result
}

/** Fire one `session/event` event. */
function sessionEvent(listeners, session, event) {
  for (const entry of listeners.get('session/event') ?? []) {
    entry.handler(session, event)
  }
}

/** The text of the first user message. */
function firstUserText(messages) {
  const user = messages.find((message) => message.role === 'user')
  return user.content.map((block) => block.text).join('')
}

test('a subagent receives the bound prompt in its first turn', async () => {
  await withLifecycle(async ({ store, listeners }) => {
    const prompt = store.createPrompt({
      title: 'House rules',
      content: 'Always answer in Chinese.',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })
    store.createBinding({
      promptId: prompt.id,
      sessionId: 'parent-1',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })

    const agent = subagentAgent('child-1', 'parent-1')
    await created(listeners, agent, 'startup')

    const decision = await preStep(listeners, agent, [
      { id: 'm1', role: 'user', content: [{ type: 'text', text: 'Do the thing' }] },
    ])
    const text = firstUserText(decision.messages)
    assert.match(text, /House rules/)
    assert.match(text, /Always answer in Chinese\./)
    // The block comes first, the task second.
    assert.ok(text.indexOf('House rules') < text.indexOf('Do the thing'))
  })
})

test('the following turns of the same subagent get nothing', async () => {
  await withLifecycle(async ({ store, listeners }) => {
    const prompt = store.createPrompt({
      title: 'Once',
      content: 'body',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })
    store.createBinding({
      promptId: prompt.id,
      sessionId: 'parent-1',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })

    const agent = subagentAgent('child-1', 'parent-1')
    await created(listeners, agent, 'startup')
    await preStep(listeners, agent, [
      { id: 'm1', role: 'user', content: [{ type: 'text', text: 'first' }] },
    ])
    const second = await preStep(listeners, agent, [
      { id: 'm2', role: 'user', content: [{ type: 'text', text: 'second' }] },
    ])
    assert.doesNotMatch(firstUserText(second.messages), /Once/)
  })
})

test('a subagent of another parent gets nothing', async () => {
  await withLifecycle(async ({ store, listeners }) => {
    const prompt = store.createPrompt({
      title: 'Only mine',
      content: 'body',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })
    store.createBinding({
      promptId: prompt.id,
      sessionId: 'parent-1',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })

    const agent = subagentAgent('child-2', 'parent-2')
    await created(listeners, agent, 'startup')
    const decision = await preStep(listeners, agent, [
      { id: 'm1', role: 'user', content: [{ type: 'text', text: 'hello' }] },
    ])
    assert.doesNotMatch(firstUserText(decision.messages), /Only mine/)
  })
})

test('a resumed subagent receives the prompt again', async () => {
  await withLifecycle(async ({ store, listeners }) => {
    const prompt = store.createPrompt({
      title: 'Resumed',
      content: 'body',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })
    store.createBinding({
      promptId: prompt.id,
      sessionId: 'parent-1',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })

    const agent = subagentAgent('child-1', 'parent-1')
    await created(listeners, agent, 'startup')
    await preStep(listeners, agent, [
      { id: 'm1', role: 'user', content: [{ type: 'text', text: 'first' }] },
    ])
    await created(listeners, agent, 'resume')
    const again = await preStep(listeners, agent, [
      { id: 'm2', role: 'user', content: [{ type: 'text', text: 'again' }] },
    ])
    assert.match(firstUserText(again.messages), /Resumed/)
  })
})

test('a folded context gets one short pointer back, not the whole prompt', async () => {
  await withLifecycle(async ({ store, listeners }) => {
    const prompt = store.createPrompt({
      title: 'Folded',
      content: 'The first line of the prompt.\nThe rest of the body.',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })
    store.createBinding({
      promptId: prompt.id,
      sessionId: 'parent-1',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })

    const agent = subagentAgent('child-1', 'parent-1')
    await created(listeners, agent, 'startup')
    await preStep(listeners, agent, [
      { id: 'm1', role: 'user', content: [{ type: 'text', text: 'first' }] },
    ])

    sessionEvent(
      listeners,
      { id: 'child-1', header: { origin: 'subagent', parentSession: 'parent-1' } },
      // The surface replacement is what actually folds the context: the
      // compaction events are log-only, and `compaction/end` also fires for
      // an attempt that replaced nothing.
      {
        type: 'user/message',
        seq: 1,
        time: Date.now(),
        data: {},
        surfaceOp: { op: 'replace', startSeq: 1, endSeq: 1 },
      },
    )
    const afterFold = await preStep(listeners, agent, [
      { id: 'm2', role: 'user', content: [{ type: 'text', text: 'after the fold' }] },
    ])
    const text = firstUserText(afterFold.messages)
    assert.match(text, /Folded/)
    // The note points at the prompt instead of repeating it.
    assert.match(text, /\u3010\u63d0\u793a\u8bcd\u6307\u56de/)
    assert.doesNotMatch(text, /The rest of the body\./)

    const third = await preStep(listeners, agent, [
      { id: 'm3', role: 'user', content: [{ type: 'text', text: 'third' }] },
    ])
    assert.doesNotMatch(firstUserText(third.messages), /Folded/)
  })
})

test('a main session agent never receives a subagent prompt', async () => {
  await withLifecycle(async ({ store, listeners }) => {
    const prompt = store.createPrompt({
      title: 'Subagent only',
      content: 'body',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })
    store.createBinding({
      promptId: prompt.id,
      sessionId: '*',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })

    const agent = mainAgent('main-1')
    await created(listeners, agent, 'startup')
    const decision = await preStep(listeners, agent, [
      { id: 'm1', role: 'user', content: [{ type: 'text', text: 'hello' }] },
    ])
    assert.doesNotMatch(firstUserText(decision.messages), /Subagent only/)
  })
})

test('the injection is written to the audit trail', async () => {
  await withLifecycle(async ({ store, listeners }) => {
    const prompt = store.createPrompt({
      title: 'Audited',
      content: 'body',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })
    store.createBinding({
      promptId: prompt.id,
      sessionId: 'parent-1',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })

    const agent = subagentAgent('child-1', 'parent-1')
    await created(listeners, agent, 'startup')
    await preStep(listeners, agent, [
      { id: 'm1', role: 'user', content: [{ type: 'text', text: 'first' }] },
    ])

    const audit = store.listAudit({ promptId: prompt.id })
    const entry = audit.find((row) => row.action === 'inject.subagent')
    assert.ok(entry)
    assert.equal(entry.actor, 'subagent')
    assert.equal(entry.sessionId, 'child-1')
  })
})

test('a task-end rule archives the prompt when the subagent is gone', async () => {
  await withLifecycle(async ({ store, listeners }) => {
    const prompt = store.createPrompt({
      title: 'Ephemeral',
      content: 'body',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })
    store.createBinding({
      promptId: prompt.id,
      sessionId: 'parent-1',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
      archivePolicy: 'on_task_end',
    })

    const agent = subagentAgent('child-1', 'parent-1')
    await created(listeners, agent, 'startup')
    for (const entry of listeners.get('agent/disposed') ?? []) {
      entry.handler({ agent })
    }

    assert.equal(store.getPrompt(prompt.id).status, 'archived')
    assert.equal(store.resolveSubagentInjections('child-1', 'parent-1').length, 0)
  })
})

test('a failing lookup never breaks the step', async () => {
  // The step belongs to the agent: when the plugin's own lookup fails, the
  // decision must come back unchanged and `next()` must be consumed once.
  const directory = mkdtempSync(join(tmpdir(), 'prompt-brain-'))
  const database = openDatabase({ path: join(directory, 'brain.db') })
  const store = new PromptStore(database.db)
  const { ctx, listeners } = fakeContext()
  const policy = new InjectionPolicy()
  registerSubagentLifecycle(ctx, store, policy)
  try {
    const original = store.resolveSubagentInjections.bind(store)
    store.resolveSubagentInjections = () => {
      throw new Error('the database is gone')
    }
    const agent = subagentAgent('child-1', 'parent-1')
    let calls = 0
    let result
    for (const entry of listeners.get('agent/pre-step') ?? []) {
      result = await entry.handler(
        {
          agent,
          messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
          turn: 1,
          step: 1,
          signal: new AbortController().signal,
          modelSelection: {},
        },
        async () => {
          calls += 1
          return {
            kind: 'enter',
            messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
          }
        },
      )
    }
    store.resolveSubagentInjections = original
    assert.equal(calls, 1, 'next() must be consumed exactly once')
    assert.equal(result.kind, 'enter')
    assert.equal(firstUserText(result.messages), 'hi', 'the message must be untouched')
  } finally {
    database.close()
    rmSync(directory, { recursive: true, force: true })
  }
})

test('a failing step chain surfaces its own error', async () => {
  // The waterfall marks `next()` as consumed *before* it dispatches, so a
  // second call throws "next() called multiple times" and hides the error
  // that really happened. The plugin must not call it again: the agent's own
  // failure has to reach the agent unchanged.
  await withLifecycle(async ({ listeners }) => {
    const agent = subagentAgent('child-1', 'parent-1')
    const messages = [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }]
    let calls = 0
    const next = async () => {
      calls += 1
      if (calls > 1) throw new Error('next() called multiple times')
      throw new Error('the model was aborted')
    }
    for (const entry of listeners.get('agent/pre-step') ?? []) {
      await assert.rejects(
        async () =>
          entry.handler(
            {
              agent,
              messages,
              turn: 1,
              step: 1,
              signal: new AbortController().signal,
              modelSelection: {},
            },
            next,
          ),
        (error) => {
          assert.match(error.message, /the model was aborted/)
          assert.doesNotMatch(error.message, /next\(\) called multiple times/)
          return true
        },
      )
    }
    assert.equal(calls, 1, 'next() must be consumed exactly once')
  })
})

test('a main session step never touches the database', async () => {
  // The pre-step hook runs for every agent of the host. A main session must
  // not pay for a lookup.
  const directory = mkdtempSync(join(tmpdir(), 'prompt-brain-'))
  const database = openDatabase({ path: join(directory, 'brain.db') })
  const store = new PromptStore(database.db)
  const { ctx, listeners } = fakeContext()
  const policy = new InjectionPolicy()
  registerSubagentLifecycle(ctx, store, policy)
  try {
    let lookups = 0
    const original = store.resolveSubagentInjections.bind(store)
    store.resolveSubagentInjections = (...args) => {
      lookups += 1
      return original(...args)
    }
    const messages = [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }]
    let calls = 0
    for (const entry of listeners.get('agent/pre-step') ?? []) {
      await entry.handler(
        {
          agent: mainAgent('main-1'),
          messages,
          turn: 1,
          step: 1,
          signal: new AbortController().signal,
          modelSelection: {},
        },
        async () => {
          calls += 1
          return { kind: 'enter', messages }
        },
      )
    }
    store.resolveSubagentInjections = original
    assert.equal(calls, 1)
    assert.equal(lookups, 0, 'a main session must not query the library')
  } finally {
    database.close()
    rmSync(directory, { recursive: true, force: true })
  }
})

test('a compaction that replaced nothing is not a fold', async () => {
  // `compaction/end` also fires for an attempt that failed: the context was
  // never replaced, so the prompt is still in it and must not be re-injected.
  await withLifecycle(async ({ store, listeners }) => {
    const prompt = store.createPrompt({
      title: 'House rules',
      content: 'The rest of the body.',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })
    store.createBinding({
      promptId: prompt.id,
      sessionId: 'parent-1',
      scope: 'subagent',
      injectMode: 'subagent_lifecycle',
    })
    const agent = subagentAgent('child-1', 'parent-1')

    await preStep(listeners, agent, [
      { id: 'm1', role: 'user', content: [{ type: 'text', text: 'first' }] },
    ])

    sessionEvent(
      listeners,
      { id: 'child-1', header: { origin: 'subagent', parentSession: 'parent-1' } },
      { type: 'compaction/end', seq: 1, time: Date.now(), data: { error: 'boom' } },
    )

    const after = await preStep(listeners, agent, [
      { id: 'm2', role: 'user', content: [{ type: 'text', text: 'after the failed fold' }] },
    ])
    const text = firstUserText(after.messages)
    // No re-anchor note: the context was never folded.
    assert.doesNotMatch(text, /提示词指回/)
    assert.doesNotMatch(text, /Folded/)
  })
})
