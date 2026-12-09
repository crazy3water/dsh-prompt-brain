/**
 * Tests for the visible, per-turn prepending.
 *
 * This is the rule the whole plugin exists for: a bound prompt shows up in the
 * composer on every turn, without the user pressing anything.
 */
import assert from 'node:assert/strict'
import test from 'node:test'

const { decideInjection, buildPromptBlock, hasBlock } = await import(
  '../lib/index.js'
)

/** One injection as the client receives it. */
function injection(overrides = {}) {
  return {
    promptId: 'p1',
    title: 'House rules',
    content: 'Always answer in Chinese.',
    blockId: 'p1:1',
    bindingId: 1,
    injectMode: 'main_every_turn',
    alreadyInjected: false,
    // The host says whether this turn must carry the block.
    inject: true,
    ...overrides,
  }
}

test('the block is prepended to an empty draft', () => {
  // The composer is empty and the binding is already known: the block still
  // goes in, because the user never touched the draft.
  const decision = decideInjection(
    { previousDraft: '', draft: '', phase: 'plain' },
    [injection()],
    [],
  )
  assert.equal(decision.text, buildPromptBlock('House rules', 'Always answer in Chinese.'))
  assert.equal(decision.injections.length, 1)
})

test('the block is prepended above what the user typed', () => {
  const decision = decideInjection(
    { previousDraft: '', draft: 'hello', phase: 'plain' },
    [injection()],
    [],
  )
  assert.equal(decision.text, buildPromptBlock('House rules', 'Always answer in Chinese.'))
  assert.equal(decision.injections.length, 1)
})

test('a busy composer is never edited', () => {
  for (const phase of ['adjudicating', 'claimed', 'submitting', 'sending']) {
    const decision = decideInjection(
      { previousDraft: 'a', draft: 'b', phase },
      [injection()],
      [],
    )
    assert.equal(decision.text, '')
  }
})

test('the block is not prepended twice', () => {
  const block = buildPromptBlock('House rules', 'Always answer in Chinese.')
  const decision = decideInjection(
    { previousDraft: block, draft: `${block}hello`, phase: 'plain' },
    [injection()],
    [],
  )
  assert.equal(decision.text, '')
})

test('a removed block is reported instead of being put back', () => {
  const block = buildPromptBlock('House rules', 'Always answer in Chinese.')
  const decision = decideInjection(
    { previousDraft: `${block}hello`, draft: 'hello', phase: 'plain' },
    [injection()],
    [],
  )
  assert.equal(decision.text, '')
  assert.ok(decision.removed)
  assert.equal(decision.removed.promptId, 'p1')
})

test('a cleared draft is not a removal', () => {
  const block = buildPromptBlock('House rules', 'Always answer in Chinese.')
  const decision = decideInjection(
    { previousDraft: `${block}hello`, draft: '', phase: 'plain' },
    [injection()],
    [],
  )
  assert.equal(decision.removed, null)
})

test('a suppressed prompt stays out of the draft', () => {
  const decision = decideInjection(
    { previousDraft: '', draft: 'hello', phase: 'plain' },
    [injection()],
    ['p1'],
  )
  assert.equal(decision.text, '')
})

test('the first-turn mode stops after the first injection', () => {
  // The host says this turn does not need the prompt any more.
  const once = injection({
    injectMode: 'main_first_turn',
    alreadyInjected: true,
    inject: false,
  })
  const decision = decideInjection(
    { previousDraft: '', draft: 'hello', phase: 'plain' },
    [once],
    [],
  )
  assert.equal(decision.text, '')
})

test('several prompts are prepended in one go', () => {
  const second = injection({
    promptId: 'p2',
    title: 'Second',
    content: 'body',
    bindingId: 2,
  })
  const decision = decideInjection(
    { previousDraft: '', draft: 'hello', phase: 'plain' },
    [injection(), second],
    [],
  )
  assert.equal(decision.injections.length, 2)
  assert.match(decision.text, /House rules/)
  assert.match(decision.text, /Second/)
})

test('the block helpers agree with each other', () => {
  const block = buildPromptBlock('Title', 'Body')
  assert.ok(hasBlock(block, 'Title'))
  assert.ok(!hasBlock(block, 'Other'))
  assert.match(block, /【提示词块 · Title】/)
})

test('a prompt the host does not ask for stays out of the draft', () => {
  // The host knows the prompt is still in the context: this turn does not
  // have to carry it again.
  const settled = injection({
    injectMode: 'main_first_and_compaction',
    alreadyInjected: true,
    inject: false,
  })
  const decision = decideInjection(
    { previousDraft: '', draft: 'hello', phase: 'plain' },
    [settled],
    [],
  )
  assert.equal(decision.text, '')
  assert.equal(decision.injections.length, 0)
})
