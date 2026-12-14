import test from 'node:test';
import assert from 'node:assert/strict';
import { createVerification, SITE_KEY } from '../js/services/turnstile.mjs';
import { bookingPayload, sendBooking } from '../js/services/booking.mjs';
import { validateBooking } from '../supabase/functions/submit-booking/handler.mjs';

function fixture() {
  const container = {}, notice = {};
  let clock = 0, renders = 0, resets = 0, options;
  const api = { render(element, config) { assert.equal(element, container); options = config; renders++; return 'widget'; }, reset(id) { assert.equal(id, 'widget'); resets++; } };
  const verification = createVerification(container, notice, async () => api, () => clock);
  return { verification, notice, get options() { return options; }, get renders() { return renders; }, get resets() { return resets; }, setClock(value) { clock = value; } };
}

test('widget renders once with the public site key and backend action; tokens are single-use', async () => {
  const f = fixture();
  assert.equal(f.verification.takeToken(), '');
  await Promise.all([f.verification.start(), f.verification.start()]);
  assert.equal(f.renders, 1); assert.equal(f.options.sitekey, SITE_KEY); assert.equal(f.options.action, 'booking');
  f.options.callback('first'); assert.equal(f.verification.takeToken(), 'first'); assert.equal(f.verification.takeToken(), '');
  f.verification.reset(); assert.equal(f.resets, 1);
  f.options.callback('second'); assert.equal(f.verification.takeToken(), 'second');
});

test('expiration, timeout, errors and unsupported browsers invalidate tokens', async () => {
  const f = fixture(); await f.verification.start();
  for (const name of ['expired-callback', 'timeout-callback', 'error-callback', 'unsupported-callback']) {
    f.options.callback('token'); f.options[name](); assert.equal(f.verification.takeToken(), '');
  }
  f.options.callback('token'); f.setClock(300000);
  assert.equal(f.verification.takeToken(), ''); assert.equal(f.resets, 1);
});

test('widget load failure remains closed and reports a concise verification error', async () => {
  const notice = {};
  const verifier = createVerification({}, notice, async () => { throw Error('blocked'); });
  await verifier.start(); assert.equal(verifier.takeToken(), ''); assert.equal(notice.textContent, 'Verification unavailable.');
});

test('booking widgets isolate tokens across different forms', async () => {
  const a = fixture(), b = fixture(); await Promise.all([a.verification.start(), b.verification.start()]);
  a.options.callback('A'); b.options.callback('B'); a.verification.reset();
  assert.equal(a.verification.takeToken(), ''); assert.equal(b.verification.takeToken(), 'B');
});

test('both frontend payloads including verification tokens satisfy backend validation', async () => {
  for (const type of ['teaching', 'paper_class']) {
    const payload = bookingPayload(type, { student: 'Test Student', email: 'test@example.invalid', phone: '01234567890', year: 'Year 4', subject: 'Maths', notes: 'Test only' });
    const verified = { ...payload, turnstile_token: 'test-token' };
    assert.equal(await sendBooking(verified, { origin: 'https://examteq.com', fetcher: async (_, request) => {
      assert.deepEqual(validateBooking(JSON.parse(request.body)), verified);
      return { status: 200, json: async () => ({ code: 'received' }) };
    } }), 'received');
  }
});

// Fresh module instances isolate the singleton loader in these tests.
test('loader waits for the provider callback and shares a single script', async () => {
  const { loadTurnstile } = await import('../js/services/turnstile.mjs?loader-success');
  const page = { turnstile: { ready() { throw Error('not ready'); } } };
  const script = {};
  let appended = 0;
  const doc = { createElement: () => script, head: { append(element) {
    appended++;
    assert.equal(element, script);
    assert.equal(typeof page.examteqTurnstileLoaded, 'function');
  } } };
  const first = loadTurnstile(page, doc);
  assert.equal(loadTurnstile(page, doc), first);
  assert.equal(appended, 1);
  assert.equal(new URL(script.src).searchParams.get('onload'), 'examteqTurnstileLoaded');
  let ready = false;
  first.then(() => { ready = true; });
  await Promise.resolve();
  assert.equal(ready, false);
  const api = { render() {}, reset() {} };
  page.turnstile = api;
  page.examteqTurnstileLoaded();
  assert.equal(await first, api);
  assert.equal(ready, true);
});

test('loader rejects a failed script without granting verification', async () => {
  const { loadTurnstile } = await import('../js/services/turnstile.mjs?loader-error');
  const page = {}, script = {};
  const doc = { createElement: () => script, head: { append() {} } };
  const result = loadTurnstile(page, doc);
  script.onerror();
  await assert.rejects(result, /script failed to load/);
  page.examteqTurnstileLoaded();
  await assert.rejects(result, /script failed to load/);
});

test('loader rejects an incomplete API even after the provider callback', async () => {
  const { loadTurnstile } = await import('../js/services/turnstile.mjs?loader-incomplete');
  const page = { turnstile: {} };
  const doc = { createElement: () => ({}), head: { append() {} } };
  const result = loadTurnstile(page, doc);
  page.examteqTurnstileLoaded();
  await assert.rejects(result, /API unavailable/);
});
