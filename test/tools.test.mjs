/**
 * Tool tests: the channel the main agent uses to hand a prompt to its
 * subagents, and the archive rule.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

const { openDatabase, PromptStore, registerPromptBrainTools } = await import(
  '../lib/index.js'
)

/** A host context that collects the registered tools. */
function fakeContext() {
  const tools = new Map()
  const ctx = {
    effect(execute) {
      const disposer = execute()
      return () => {
        if (typeof disposer === 'function') disposer()
      }
    },
    logger: { info() {}, warn() {}, error() {} },
    tools: {
      register(definition) {
        tools.set(definition.name, definition)
        return () => tools.delete(definition.name)
      },
    },
  }
  return { ctx, tools }
}

/** A temporary store plus the registered tools. */
async function withTools(run) {
  const directory = mkdtempSync(join(tmpdir(), 'prompt-brain-'))
  const database = openDatabase({ path: join(directory, 'brain.db') })
  const store = new PromptStore(database.db)
  const { ctx, tools } = fakeContext()
  registerPromptBrainTools(ctx, store)
  try {
    await run({ store, tools })
  } finally {
    database.close()
    rmSync(directory, { recursive: true, force: true })
  }
}

/** The execution identity the harness hands to a tool body. */
function execution(agentId) {
  return { agent: { id: agentId }, signal: new AbortController().signal }
}

test('the library exposes the three prompt tools', async () => {
  await withTools(({ tools }) => {
    assert.ok(tools.has('share_prompt_to_subagents'))
    assert.ok(tools.has('archive_prompt'))
    assert.ok(tools.has('list_prompt_library'))
  })
})

test('sharing a prompt parks it in the library and binds it to the caller', async () => {
  await withTools(({ store, tools }) => {
    const result = tools.get('share_prompt_to_subagents').execute(
      { title: 'House rules', content: 'Always answer in Chinese.' },
      execution('agent-1'),
    )
    return result.then((value) => {
      assert.ok(value.prompt_id)
      assert.equal(value.scope, 'subagent')
      assert.equal(value.target, 'agent-1')
      assert.equal(value.inject_mode, 'subagent_lifecycle')

      const prompt = store.getPrompt(value.prompt_id)
      assert.equal(prompt.title, 'House rules')
      assert.equal(prompt.scope, 'subagent')

      const bindings = store.listBindings({ promptId: value.prompt_id })
      assert.equal(bindings.length, 1)
      assert.equal(bindings[0].sessionId, 'agent-1')
      assert.equal(bindings[0].injectMode, 'subagent_lifecycle')
    })
  })
})

test('sharing a prompt to every agent binds it to the wildcard', async () => {
  await withTools(({ store, tools }) => {
    return tools
      .get('share_prompt_to_subagents')
      .execute(
        { title: 'For all', content: 'body', target_scope: 'all' },
        execution('agent-1'),
      )
      .then((value) => {
        assert.equal(value.target, '*')
        const bindings = store.listBindings({ promptId: value.prompt_id })
        assert.equal(bindings[0].sessionId, '*')
      })
  })
})

test('sharing a prompt without a body is refused', async () => {
  await withTools(({ tools }) => {
    return assert.rejects(
      async () =>
        tools
          .get('share_prompt_to_subagents')
          .execute({ title: 'Empty' }, execution('agent-1')),
      /content/,
    )
  })
})

test('the tool writes an audit record', async () => {
  await withTools(({ store, tools }) => {
    return tools
      .get('share_prompt_to_subagents')
      .execute({ title: 'Audited', content: 'body' }, execution('agent-1'))
      .then((value) => {
        const audit = store.listAudit({ promptId: value.prompt_id })
        assert.ok(audit.some((entry) => entry.action === 'tool.share_prompt_to_subagents'))
      })
  })
})

test('archiving a prompt stops the injection and keeps the trail', async () => {
  await withTools(({ store, tools }) => {
    return tools
      .get('share_prompt_to_subagents')
      .execute({ title: 'Temporary', content: 'body' }, execution('agent-1'))
      .then((value) =>
        tools
          .get('archive_prompt')
          .execute({ prompt_id: value.prompt_id, reason: 'done' }, execution('agent-1'))
          .then((archived) => {
            assert.equal(archived.archived, true)
            assert.equal(store.getPrompt(value.prompt_id).status, 'archived')
            assert.equal(
              store.resolveSubagentInjections('agent-1', undefined).length,
              0,
            )
            const audit = store.listAudit({ promptId: value.prompt_id })
            assert.ok(audit.some((entry) => entry.action === 'tool.archive_prompt'))
            assert.ok(audit.some((entry) => entry.reason === 'done'))
          }),
      )
  })
})

test('the library can be listed back to the agent', async () => {
  await withTools(({ tools }) => {
    return tools
      .get('share_prompt_to_subagents')
      .execute({ title: 'Listed', content: 'body', tags: ['x'] }, execution('agent-1'))
      .then(() =>
        tools.get('list_prompt_library').execute({}, execution('agent-1')).then((value) => {
          assert.equal(value.prompts.length, 1)
          assert.equal(value.prompts[0].title, 'Listed')
          assert.deepEqual(value.prompts[0].tags, ['x'])
          assert.equal(value.prompts[0].bound_sessions.length, 1)
        }),
      )
  })
})

test('the disposer takes the tools out of the registry', async () => {
  // The tool registry belongs to the tools service, not to this plugin: a
  // registration made through it survives the plugin unless the plugin
  // releases it by hand.
  const directory = mkdtempSync(join(tmpdir(), 'prompt-brain-'))
  const database = openDatabase({ path: join(directory, 'brain.db') })
  const store = new PromptStore(database.db)
  const { ctx, tools } = fakeContext()
  try {
    const dispose = registerPromptBrainTools(ctx, store)
    assert.equal(tools.size, 3)
    dispose()
    assert.equal(tools.size, 0, 'the tools must not outlive the plugin')
  } finally {
    database.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
