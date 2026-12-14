import { shuffle } from './random.mjs';

// A fact has the same mathematical meaning in a practice session and a flashcard.
// Keep the existing table range and operation order in both tools.
export function buildTableFacts(tables, operation, { interleave = false } = {}) {
  const facts = [];
  function addFacts(table, multiplier) {
    const product = table * multiplier;
    if (operation === 'mul' || operation === 'mix') {
      facts.push({ kind: 'mul', a: table, b: multiplier, ans: product,
        text: `${table} × ${multiplier} = ?` });
    }
    if (operation === 'div' || operation === 'mix') {
      facts.push({ kind: 'div', a: product, b: table, ans: multiplier,
        text: `${product} ÷ ${table} = ?` });
    }
  }
  if (interleave) {
    for (let multiplier = 1; multiplier <= 12; multiplier++) {
      for (const table of tables) addFacts(table, multiplier);
    }
  } else {
    for (const table of tables) {
      for (let multiplier = 1; multiplier <= 12; multiplier++) addFacts(table, multiplier);
    }
  }
  return facts;
}

export function buildPracticePool(tables, operation, mode, order, random = Math.random) {
  const pool = buildTableFacts(tables, operation, { interleave: order === 'sequential' })
    .map(fact => ({ ...fact, qMode: mode === 'mix' ? (random() < 0.5 ? 'fill' : 'mcq') : mode }));
  if (order !== 'sequential') shuffle(pool, random);
  return pool;
}

// Fill the requested session with complete cycles before repeating any fact.
// Keep the first cycle identical to buildPracticePool for the same random source.
export function buildPracticeSession(tables, operation, mode, order, goal, random = Math.random) {
  if (![10, 20, 30].includes(goal)) throw new RangeError('Unsupported practice goal');
  const session = [];
  while (session.length < goal) {
    const cycle = buildPracticePool(tables, operation, mode, order, random);
    if (cycle.length === 0) return session;
    // A shuffled cycle must not start with the previous cycle's final fact.
    if (order !== 'sequential' && cycle.length > 1 &&
        cycle[0].text === session.at(-1)?.text) {
      [cycle[0], cycle[1]] = [cycle[1], cycle[0]];
    }
    session.push(...cycle.slice(0, goal - session.length));
  }
  return session;
}

// Preserve the original positive near-miss range, but sample without replacement.
export function buildTimesTableOptions(correct, random = Math.random) {
  if (!Number.isInteger(correct) || correct < 1 || correct > 144) {
    throw new RangeError('Expected a times-table answer from 1 to 144');
  }
  const span = Math.max(3, Math.round(Math.max(10, correct) * 0.25));
  const candidates = [];
  for (let value = Math.max(1, correct - span); value <= correct + span; value++) {
    if (value !== correct) candidates.push(value);
  }
  shuffle(candidates, random);
  return shuffle([correct, ...candidates.slice(0, 3)], random);
}

export function buildFlashcardPool(tables, operation, order, random = Math.random) {
  const pool = buildTableFacts(tables, operation).map(({ text, ...fact }) => ({
    ...fact, front: text, back: text.replace('?', String(fact.ans)),
  }));
  if (order === 'random') shuffle(pool, random);
  return pool;
}
