import assert from 'node:assert/strict';
import test from 'node:test';
import { shuffle } from '../js/core/random.mjs';
import { buildTableFacts, buildPracticePool, buildFlashcardPool } from '../js/core/times-tables.mjs';

const tables = Array.from({ length: 12 }, (_, i) => i + 1);
function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}
function assertFact(fact) {
  const { kind, a, b, ans } = fact;
  assert.ok(Number.isInteger(ans));
  assert.ok(a > 0 && b > 0);
  assert.equal(ans, kind === 'mul' ? a * b : a / b);
  if (kind === 'div') assert.equal(ans * b, a);
}

test('all multiplication and inverse-division facts are correct and distinct', () => {
  for (const [operation, count] of [['mul', 144], ['div', 144], ['mix', 288]]) {
    for (const interleave of [false, true]) {
      const facts = buildTableFacts(tables, operation, { interleave });
      assert.equal(facts.length, count);
      assert.equal(new Set(facts.map(fact => fact.text)).size, count);
      for (const fact of facts) assertFact(fact);
    }
  }
});

test('sequential practice interleaves tables while flashcards group by table', () => {
  const practice = buildPracticePool([2, 5], 'mul', 'fill', 'sequential');
  const flashcards = buildFlashcardPool([2, 5], 'mul', 'sequential');
  assert.deepEqual(practice.slice(0, 4).map(q => q.text), [
    '2 × 1 = ?', '5 × 1 = ?', '2 × 2 = ?', '5 × 2 = ?',
  ]);
  assert.deepEqual(flashcards.slice(0, 4).map(q => q.front), [
    '2 × 1 = ?', '2 × 2 = ?', '2 × 3 = ?', '2 × 4 = ?',
  ]);
  assert.equal(practice.length, 24);
  assert.equal(flashcards.length, 24);
});

test('mixed operations preserve the multiplication then division ordering', () => {
  const facts = buildTableFacts([3], 'mix');
  assert.deepEqual(facts.slice(0, 4).map(q => q.text), [
    '3 × 1 = ?', '3 ÷ 3 = ?', '3 × 2 = ?', '6 ÷ 3 = ?',
  ]);
});

test('practice preserves fixed modes and assigns mixed modes using its random source', () => {
  for (const mode of ['fill', 'mcq']) {
    assert.ok(buildPracticePool([4], 'mix', mode, 'sequential').every(q => q.qMode === mode));
  }
  for (const [draw, expected] of [[0, 'fill'], [0.9, 'mcq']]) {
    assert.ok(buildPracticePool([4], 'mix', 'mix', 'sequential', () => draw)
      .every(q => q.qMode === expected));
  }
});

test('randomised pools reproduce a seed and preserve the complete fact set', () => {
  for (const build of [
    (order, random) => buildPracticePool(tables, 'mix', 'mix', order, random),
    (order, random) => buildFlashcardPool(tables, 'mix', order, random),
  ]) {
    const first = build('random', seededRandom(42));
    assert.deepEqual(first, build('random', seededRandom(42)));
    const keys = pool => pool.map(q => q.text ?? q.front).sort();
    assert.deepEqual(keys(first), keys(build('sequential', seededRandom(42))));
  }
});

test('flashcards show correct answers and empty selections produce empty pools', () => {
  for (const card of buildFlashcardPool(tables, 'mix', 'sequential')) {
    assertFact(card);
    assert.equal(card.back, card.front.replace('?', String(card.ans)));
  }
  assert.deepEqual(buildFlashcardPool([], 'mix', 'random'), []);
  assert.deepEqual(buildPracticePool([], 'mix', 'mix', 'random'), []);
});

test('shuffle operates in place and preserves every element including duplicates', () => {
  const items = [1, 1, 2, 3, 4];
  assert.equal(shuffle(items, seededRandom(42)), items);
  assert.deepEqual([...items].sort(), [1, 1, 2, 3, 4]);
  assert.deepEqual(shuffle([]), []);
  assert.deepEqual(shuffle([1]), [1]);
});
