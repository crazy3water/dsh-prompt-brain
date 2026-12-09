/**
 * Tests for the visible, per-turn prepending.
 *
 * This is the rule the whole plugin exists for: a bound prompt shows up in
 * the composer, on every turn that needs it, without the user pressing
 * anything.
 */
import assert from 'node:assert/strict'
import test from 'node:test'

const { decideInjection, needsInjectionNow, buildPromptBlock, hasBlock } =
  await import('../lib/index.js')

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
    // The host's verdict, used when the browser cannot see the folds.
    inject: true,
    // When the prompt last entered the context, on the host's clock.
    injectedAt: null,
    ...overrides,
  }
}

/** The context facts the decision needs. */
function context(overrides = {}) {
  return {
    lastFoldAt: null,
    injectedAt: (injection) => injection.injectedAt,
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
    context(),
  )
  assert.equal(
    decision.text,
    buildPromptBlock('House rules', 'Always answer in Chinese.'),
  )
  assert.equal(decision.injections.length, 1)
})

test('the block is prepended above what the user typed', () => {
  const decision = decideInjection(
    { previousDraft: '', draft: 'hello', phase: 'plain' },
    [injection()],
    [],
    context(),
  )
  assert.equal(
    decision.text,
    buildPromptBlock('House rules', 'Always answer in Chinese.'),
  )
  assert.equal(decision.injections.length, 1)
})

test('a busy composer is never edited', () => {
  const decision = decideInjection(
    { previousDraft: '', draft: 'hello', phase: 'sending' },
    [injection()],
    [],
    context(),
  )
  assert.equal(decision.text, '')
})

test('the block is not prepended twice', () => {
  const block = buildPromptBlock('House rules', 'Always answer in Chinese.')
  const decision = decideInjection(
    { previousDraft: block, draft: `${block}hello`, phase: 'plain' },
    [injection()],
    [],
    context(),
  )
  assert.equal(decision.text, '')
})

test('a removed block is reported instead of being put back', () => {
  const block = buildPromptBlock('House rules', 'Always answer in Chinese.')
  const decision = decideInjection(
    { previousDraft: `${block}hello`, draft: 'hello', phase: 'plain' },
    [injection()],
    [],
    context(),
  )
  assert.equal(decision.removed?.promptId, 'p1')
  assert.equal(decision.text, '')
})

test('a cleared draft is not a removal', () => {
  const block = buildPromptBlock('House rules', 'Always answer in Chinese.')
  const decision = decideInjection(
    { previousDraft: `${block}hello`, draft: '', phase: 'plain' },
    [injection()],
    [],
    context(),
  )
  assert.equal(decision.removed, null)
})

test('a suppressed prompt stays out of the draft', () => {
  const decision = decideInjection(
    { previousDraft: '', draft: 'hello', phase: 'plain' },
    [injection()],
    ['p1'],
    context(),
  )
  assert.equal(decision.text, '')
})

test('the first-turn mode stops after the first injection', () => {
  const once = injection({
    injectMode: 'main_first_turn',
    alreadyInjected: true,
    injectedAt: 100,
  })
  const decision = decideInjection(
    { previousDraft: '', draft: 'hello', phase: 'plain' },
    [once],
    [],
    context(),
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
    context(),
  )
  assert.equal(decision.injections.length, 2)
  assert.match(decision.text, /House rules/)
  assert.match(decision.text, /Second/)
})

test('a prompt the host does not ask for stays out of the draft', () => {
  const settled = injection({
    injectMode: 'main_first_and_compaction',
    alreadyInjected: true,
    injectedAt: 100,
    inject: false,
  })
  const decision = decideInjection(
    { previousDraft: '', draft: 'hello', phase: 'plain' },
    [settled],
    [],
    context({ lastFoldAt: 50 }),
  )
  assert.equal(decision.text, '')
  assert.equal(decision.injections.length, 0)
})

test('the every-turn mode always asks for the prompt', () => {
  assert.equal(
    needsInjectionNow(
      injection({ injectMode: 'main_every_turn', injectedAt: 100 }),
      context({ lastFoldAt: 200 }),
    ),
    true,
  )
})

test('the first-turn mode asks once and then stops', () => {
  assert.equal(
    needsInjectionNow(
      injection({ injectMode: 'main_first_turn', injectedAt: null }),
      context(),
    ),
    true,
  )
  assert.equal(
    needsInjectionNow(
      injection({ injectMode: 'main_first_turn', injectedAt: 100 }),
      context({ lastFoldAt: 200 }),
    ),
    false,
  )
})

test('the first-turn-plus-compaction mode asks again after a fold', () => {
  // Never injected: the first turn carries it.
  assert.equal(
    needsInjectionNow(
      injection({ injectMode: 'main_first_and_compaction', injectedAt: null }),
      context(),
    ),
    true,
  )
  // Injected, and the context was folded BEFORE the injection: it is still
  // there.
  assert.equal(
    needsInjectionNow(
      injection({ injectMode: 'main_first_and_compaction', injectedAt: 300 }),
      context({ lastFoldAt: 200 }),
    ),
    false,
  )
  // Injected, and the context was folded AFTER the injection: it is gone.
  assert.equal(
    needsInjectionNow(
      injection({ injectMode: 'main_first_and_compaction', injectedAt: 100 }),
      context({ lastFoldAt: 200 }),
    ),
    true,
  )
})

test('without the projection the host verdict stands', () => {
  // The browser cannot see the folds (no projection): it falls back to what
  // the host said.
  const settled = injection({
    injectMode: 'main_first_and_compaction',
    alreadyInjected: true,
    injectedAt: 100,
    inject: false,
  })
  assert.equal(
    needsInjectionNow(settled, context({ lastFoldAt: null })),
    false,
  )
  const wanted = injection({
    injectMode: 'main_first_and_compaction',
    alreadyInjected: true,
    injectedAt: 100,
    inject: true,
  })
  assert.equal(needsInjectionNow(wanted, context({ lastFoldAt: null })), true)
})

test('the block helpers agree with each other', () => {
  const block = buildPromptBlock('House rules', 'Always answer in Chinese.')
  assert.equal(hasBlock(block, 'House rules'), true)
  assert.equal(hasBlock('hello', 'House rules'), false)
})
