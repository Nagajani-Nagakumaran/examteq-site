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

export function buildFlashcardPool(tables, operation, order, random = Math.random) {
  const pool = buildTableFacts(tables, operation).map(({ text, ...fact }) => ({
    ...fact, front: text, back: text.replace('?', String(fact.ans)),
  }));
  if (order === 'random') shuffle(pool, random);
  return pool;
}
