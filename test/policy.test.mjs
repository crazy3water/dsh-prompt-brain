/**
 * When a turn must carry a bound prompt.
 *
 * The host owns this decision, because only the host knows when the context
 * was folded: a compaction takes the prompt out of the model's context, and
 * the next turn has to carry it again.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

const { needsInjectionFor, InjectionPolicy } = await import('../lib/index.js')

/** A binding as the store hands it over. */
function binding(overrides = {}) {
  return {
    id: 1,
    promptId: 'p1',
    sessionId: 'S1',
    scope: 'main',
    injectMode: 'main_first_and_compaction',
    active: true,
    createdAt: 0,
    updatedAt: 0,
    injectedAt: null,
    lifecycle: 'first',
    archivePolicy: 'manual',
    ...overrides,
  }
}

test('the every-turn mode always asks for the prompt', () => {
  assert.equal(needsInjectionFor('main_every_turn', null, 0), true)
  assert.equal(needsInjectionFor('main_every_turn', 100, 0), true)
  assert.equal(needsInjectionFor('main_every_turn', 100, 200), true)
})

test('the first-turn mode asks once and then stops', () => {
  assert.equal(needsInjectionFor('main_first_turn', null, 0), true)
  assert.equal(needsInjectionFor('main_first_turn', 100, 0), false)
  // Even a compaction does not bring it back.
  assert.equal(needsInjectionFor('main_first_turn', 100, 200), false)
})

test('the first-turn-plus-compaction mode asks again after a fold', () => {
  assert.equal(needsInjectionFor('main_first_and_compaction', null, 0), true)
  // Still in the context: no need to carry it again.
  assert.equal(needsInjectionFor('main_first_and_compaction', 100, 0), false)
  assert.equal(needsInjectionFor('main_first_and_compaction', 100, 100), false)
  // The context was folded after the injection: the prompt is gone.
  assert.equal(needsInjectionFor('main_first_and_compaction', 100, 200), true)
})

test('the policy remembers the last fold of every session', () => {
  const policy = new InjectionPolicy()
  assert.equal(policy.lastCompaction('S1'), 0)
  policy.recordCompaction('S1', 500)
  policy.recordCompaction('S1', 300)
  assert.equal(policy.lastCompaction('S1'), 500)
  assert.equal(policy.lastCompaction('S2'), 0)
})

test('the policy judges a binding per session', () => {
  const policy = new InjectionPolicy()
  const bound = binding({ injectedAt: 100 })
  assert.equal(policy.needsInjection(bound, 'S1'), false)
  policy.recordCompaction('S1', 200)
  assert.equal(policy.needsInjection(bound, 'S1'), true)
  // Another session is untouched by that fold.
  assert.equal(policy.needsInjection(bound, 'S2'), false)
})
