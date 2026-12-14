import assert from 'node:assert/strict';
import test from 'node:test';
import { shuffle } from '../js/core/random.mjs';
import { buildTableFacts, buildPracticePool, buildFlashcardPool, buildPracticeSession, buildTimesTableOptions } from '../js/core/times-tables.mjs';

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


test('sessions deliver the requested goal for every supported configuration', () => {
  for (const selected of [[1], [12], [2, 5], tables]) {
    for (const operation of ['mul', 'div', 'mix']) {
      for (const mode of ['fill', 'mcq', 'mix']) {
        for (const order of ['sequential', 'random']) {
          const facts = buildTableFacts(selected, operation);
          const keys = facts.map(q => q.text).sort();
          for (const goal of [10, 20, 30]) {
            const session = buildPracticeSession(selected, operation, mode, order, goal, seededRandom(42));
            assert.equal(session.length, goal);
            for (const q of session) {
              assertFact(q);
              assert.ok(keys.includes(q.text));
              assert.ok(mode === 'mix' ? ['fill', 'mcq'].includes(q.qMode) : q.qMode === mode);
            }
            for (let i = 0; i < goal; i += facts.length) {
              const cycle = session.slice(i, i + facts.length).map(q => q.text);
              assert.equal(new Set(cycle).size, cycle.length);
              if (cycle.length === facts.length) assert.deepEqual(cycle.sort(), keys);
            }
          }
        }
      }
    }
  }
});

test('sequential sessions repeat the original order after a complete cycle', () => {
  for (const operation of ['mul', 'div', 'mix']) {
    const pool = buildPracticePool([3], operation, 'fill', 'sequential');
    const session = buildPracticeSession([3], operation, 'fill', 'sequential', 30);
    assert.deepEqual(session, Array.from({ length: 30 }, (_, i) => pool[i % pool.length]));
  }
});

test('random sessions are reproducible and never repeat a fact at a cycle boundary', () => {
  for (let seed = 0; seed < 100; seed++) {
    const make = () => buildPracticeSession([7], 'mul', 'mix', 'random', 30, seededRandom(seed));
    const session = make();
    assert.deepEqual(session, make());
    for (let i = 1; i < session.length; i++) assert.notEqual(session[i].text, session[i - 1].text);
    assert.deepEqual(session.slice(0, 12), buildPracticePool([7], 'mul', 'mix', 'random', seededRandom(seed)));
  }
});

test('random cycle boundary is corrected without retrying random draws', () => {
  // First shuffle leaves the order intact; second moves the last fact to the front.
  let draws = 0;
  const random = () => draws++ === 11 ? 0 : 0.999;
  const session = buildPracticeSession([7], 'mul', 'fill', 'random', 30, random);
  assert.equal(session.length, 30);
  assert.equal(session[11].text, '7 × 12 = ?');
  assert.equal(session[12].text, '7 × 2 = ?');
  assert.equal(session[13].text, '7 × 12 = ?');
  assert.equal(new Set(session.slice(12, 24).map(q => q.text)).size, 12);
});

test('empty practice sessions terminate and unsupported goals are rejected', () => {
  assert.deepEqual(buildPracticeSession([], 'mul', 'fill', 'random', 30), []);
  for (const goal of [0, -1, 1.5, 31, Infinity, '30']) {
    assert.throws(() => buildPracticeSession([1], 'mul', 'fill', 'random', goal), RangeError);
  }
});

test('times-table distractors contain four distinct positive integers and exactly one correct answer', () => {
  for (let correct = 1; correct <= 144; correct++) {
    for (const random of [() => 0, () => 0.999, seededRandom(correct)]) {
      const options = buildTimesTableOptions(correct, random);
      assert.equal(options.length, 4);
      assert.equal(new Set(options).size, 4);
      assert.equal(options.filter(value => value === correct).length, 1);
      const span = Math.max(3, Math.round(Math.max(10, correct) * 0.25));
      assert.ok(options.every(value => Number.isInteger(value) && value > 0 && Math.abs(value - correct) <= span));
    }
  }
});

test('times-table distractors are reproducible and reject out-of-range answers', () => {
  assert.deepEqual(buildTimesTableOptions(36, seededRandom(42)), buildTimesTableOptions(36, seededRandom(42)));
  for (const answer of [0, -1, 1.5, 145, NaN, '4']) {
    assert.throws(() => buildTimesTableOptions(answer), RangeError);
  }
});
