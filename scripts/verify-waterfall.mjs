/**
 * Verification against the real cordis waterfall.
 *
 * The unit test mimics the waterfall; this script uses the real one, so that
 * the fix is checked against the semantics that actually exist:
 * `next()` is marked consumed *before* it dispatches.
 */
import { Context } from '@deepseek-ai/cordis'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  openDatabase,
  PromptStore,
  registerSubagentLifecycle,
  InjectionPolicy,
} from '../lib/index.js'

const directory = mkdtempSync(join(tmpdir(), 'prompt-brain-'))
const database = openDatabase({ path: join(directory, 'brain.db') })
const store = new PromptStore(database.db)

const ctx = new Context()
registerSubagentLifecycle(ctx, store, new InjectionPolicy())

const agent = {
  id: 'child-1',
  session: { header: { origin: 'subagent', parentSession: 'parent-1' } },
}

// The innermost listener fails the way an aborted step does.
ctx.on('agent/pre-step', async () => {
  throw new Error('the model was aborted')
})

let seen
try {
  await ctx.waterfall(
    null,
    'agent/pre-step',
    {
      agent,
      messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
      turn: 1,
      step: 1,
      signal: new AbortController().signal,
      modelSelection: {},
    },
    async () => ({ kind: 'enter', messages: [] }),
  )
  seen = 'no error'
} catch (error) {
  seen = error?.message
}

console.log('the error that reached the caller:', JSON.stringify(seen))

// The same waterfall, with the listener the plugin used to install: the catch
// calls `next()` a second time.
const old = new Context()
old.on(
  'agent/pre-step',
  async (payload, next) => {
    let decision
    try {
      decision = await next()
      return decision
    } catch (error) {
      return decision ?? next()
    }
  },
  { prepend: true },
)
old.on('agent/pre-step', async () => {
  throw new Error('the model was aborted')
})

let before
try {
  await old.waterfall(
    null,
    'agent/pre-step',
    { agent, messages: [], turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: 'enter', messages: [] }),
  )
  before = 'no error'
} catch (error) {
  before = error?.message
}
console.log('what the old listener produced:', JSON.stringify(before))

database.close()
rmSync(directory, { recursive: true, force: true })
