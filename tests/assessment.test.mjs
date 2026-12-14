import test from 'node:test';
import assert from 'node:assert/strict';
import { remainingSeconds, elapsedSeconds, scorePercentage, certificateEligible } from '../js/core/assessment.mjs';
import { parsePracticeSettings, parsePersonalBest, readStorage, writeStorage } from '../js/core/practice-settings.mjs';

test('countdown uses a fixed deadline even if callbacks are delayed', () => {
  const start = 100_000;
  const deadline = start + 300_000;
  assert.equal(remainingSeconds(deadline, start), 300);
  assert.equal(remainingSeconds(deadline, start + 10_500), 290);
  assert.equal(remainingSeconds(deadline, deadline - 1), 1);
  assert.equal(remainingSeconds(deadline, deadline), 0);
  assert.equal(remainingSeconds(deadline, deadline + 30_000), 0);
});

test('elapsed timer uses complete seconds and never becomes negative', () => {
  assert.equal(elapsedSeconds(1000, 1999), 0);
  assert.equal(elapsedSeconds(1000, 2000), 1);
  assert.equal(elapsedSeconds(1000, 12_550), 11);
  assert.equal(elapsedSeconds(1000, 999), 0);
});

test('certificate eligibility preserves the 80 percent threshold and requires completion', () => {
  for (const total of [10, 12, 15, 20, 30]) {
    const pass = Math.ceil(total * .8);
    assert.equal(certificateEligible(pass, total, total), true);
    assert.equal(certificateEligible(pass - 1, total, total), false);
    assert.equal(certificateEligible(total - 1, total - 1, total), false);
  }
  assert.equal(scorePercentage(10, 12), 83);
  assert.equal(scorePercentage(0, 0), 0);
  assert.equal(certificateEligible(0, 0, 0), false);
});

test('valid practice preferences survive storage round trips', () => {
  const settings = { selected:[7, 12], op:'mix', mode:'mcq', order:'random', goal:30 };
  assert.deepEqual(parsePracticeSettings(JSON.stringify(settings)), settings);
});

test('corrupt preferences are discarded without overriding valid fields', () => {
  for (const raw of [null, '', '{broken', 'null', '42', '[]']) {
    assert.deepEqual(parsePracticeSettings(raw), {});
  }
  assert.deepEqual(parsePracticeSettings(JSON.stringify({
    selected:[0, 1, 1, 12, 13, '5', null], op:'invalid', mode:'fill', order:'"]', goal:99,
    finished:true, attempted:10,
  })), {selected:[1, 12], mode:'fill'});
  assert.deepEqual(parsePracticeSettings('{"selected":[],"goal":20}'), {goal:20});
});

test('invalid stored personal-best values are ignored', () => {
  for (const raw of [null, '', 'NaN', '-1', '2.5', '31', 'Infinity']) assert.equal(parsePersonalBest(raw), 0);
  assert.equal(parsePersonalBest('24'), 24);
});

test('unavailable storage does not interrupt practice', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    Object.defineProperty(globalThis, 'localStorage', {configurable:true, get(){ throw new Error('Blocked'); }});
    assert.equal(readStorage('settings'), null);
    assert.doesNotThrow(() => writeStorage('settings', '{}'));
    const values = new Map();
    Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
      getItem:key => values.get(key) ?? null, setItem:(key,value) => values.set(key,value),
    }});
    writeStorage('settings', 'example');
    assert.equal(readStorage('settings'), 'example');
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  }
});
