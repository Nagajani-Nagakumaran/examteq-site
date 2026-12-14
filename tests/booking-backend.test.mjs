import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingPayload } from '../js/services/booking.mjs';
import { createBookingHandler, validateBooking, bookingEmail } from '../supabase/functions/submit-booking/handler.mjs';

const origin = 'https://examteq.com';
const form = { student: 'Test Student', parent: 'Test Parent', email: 'test@example.invalid', phone: '01234567890', day: 'Monday', time: '5:00–6:00pm', year: 'Year 4', subject: 'Maths', notes: 'Example' };
const valid = { ...bookingPayload('teaching', form), turnstile_token: 'synthetic-token' };
const config = { turnstileSecret: 'fake-secret', resendKey: 'fake-resend', supabaseUrl: 'https://example.invalid', supabaseKey: 'sb_secret_fake' };
const request = (data = valid, options = {}) => new Request('https://example.invalid/booking', {
  method: 'POST', headers: { origin, 'Content-Type': 'application/json' }, body: JSON.stringify(data), ...options,
});
function fixture({ verification = { success: true, hostname: 'examteq.com', action: 'booking' }, quota = true, email = { id: 'fake-id' }, failure } = {}) {
  const calls = [];
  const fetcher = async (url, options) => {
    const stage = url.includes('siteverify') ? 'verify' : url.includes('/rpc/') ? 'quota' : 'email';
    calls.push({ stage, url, options });
    if (failure === stage) throw new Error('provider internal details');
    return Response.json(stage === 'verify' ? verification : stage === 'quota' ? quota : email);
  };
  return { calls, handler: createBookingHandler({ ...config, fetcher }), fetcher };
}

test('backend accepts the existing payload for every supported booking type', () => {
  for (const type of ['teaching', 'paper_class', 'waiting_list']) {
    const data = { ...bookingPayload(type, { ...form, time: type === 'teaching' ? form.time : '5:00–7:00pm' }), turnstile_token: 'synthetic-token' };
    assert.deepEqual(validateBooking(data), data);
  }
});
test('backend rejects invalid fields, control characters, and unexpected recipients', () => {
  for (const changes of [{ type: 'other' }, { student_name: ' ' }, { parent_name: 'a'.repeat(101) }, { email: 'x\ny@example.invalid' }, { email: 'a@example.invalid,b@example.invalid' }, { phone: 'not a number' }, { year_group: 'Year 7' }, { preferred_slot: 'Sunday 5:00–6:00pm' }, { notes: 'Subject: Science' }, { notes: 'x'.repeat(1001) }, { turnstile_token: '' }, { to: 'attacker@example.invalid' }]) {
    assert.throws(() => validateBooking({ ...valid, ...changes }));
  }
});
test('backend email has fixed recipient and subject; untrusted text is not HTML', () => {
  const email = bookingEmail({ ...valid, student_name: '<script>example</script>' });
  assert.deepEqual(email.to, ['info@examteq.com']);
  assert.equal(email.reply_to, valid.email);
  assert.equal(email.subject, 'ExamTeq enquiry — Teaching lesson');
  assert.match(email.text, /<script>example<\/script>/);
  assert.equal(email.html, undefined);
  assert.ok(!email.text.includes(valid.turnstile_token));
});
test('preflight permits the two exact website origins and no external requests', async () => {
  const { handler, calls } = fixture();
  for (const site of [origin, 'https://www.examteq.com']) {
    const response = await handler(request(valid, { method: 'OPTIONS', body: undefined, headers: { origin: site } }));
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('access-control-allow-origin'), site);
  }
  for (const site of ['http://localhost:8000', 'https://examteq.com.example.invalid', 'null']) {
    const response = await handler(request(valid, { headers: { origin: site, 'Content-Type': 'application/json' } }));
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('access-control-allow-origin'), null);
  }
  assert.equal(calls.length, 0);
});
test('malformed, non-JSON, oversize and wrong-method requests never call services', async () => {
  const { handler, calls } = fixture();
  for (const [options, status] of [[{ body: '{' }, 400], [{ body: JSON.stringify(null) }, 400], [{ body: 'x'.repeat(8193) }, 413], [{ headers: { origin, 'Content-Type': 'text/plain' } }, 415], [{ method: 'GET', body: undefined }, 405]]) {
    assert.equal((await handler(request(valid, options))).status, status);
  }
  assert.equal(calls.length, 0);
});
test('missing secrets fail closed without network traffic', async () => {
  const { fetcher, calls } = fixture();
  for (const key of Object.keys(config)) {
    const handler = createBookingHandler({ ...config, [key]: undefined, fetcher });
    assert.equal((await handler(request())).status, 503);
  }
  assert.equal(calls.length, 0);
});
test('bot verification rejects failed, wrong-action and wrong-host tokens', async () => {
  for (const verification of [{ success: false }, { success: true, hostname: 'examteq.com', action: 'login' }, { success: true, hostname: 'other.invalid', action: 'booking' }]) {
    const { handler, calls } = fixture({ verification });
    assert.equal((await handler(request())).status, 403);
    assert.deepEqual(calls.map(x => x.stage), ['verify']);
  }
});
test('quota denial and unexpected quota results prevent email transmission', async () => {
  for (const [quota, status] of [[false, 429], [{ unexpected: true }, 503]]) {
    const { handler, calls } = fixture({ quota });
    assert.equal((await handler(request())).status, status);
    assert.deepEqual(calls.map(x => x.stage), ['verify', 'quota']);
  }
});
test('successful request verifies token, reserves quota and sends one admin email', async () => {
  const { handler, calls } = fixture();
  const response = await handler(request());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { code: 'received' });
  assert.deepEqual(calls.map(x => x.stage), ['verify', 'quota', 'email']);
  assert.deepEqual(JSON.parse(calls[0].options.body), { secret: config.turnstileSecret, response: valid.turnstile_token });
  assert.equal(calls[1].options.headers.apikey, config.supabaseKey);
  assert.equal(calls[1].options.headers.Authorization, undefined);
  assert.equal(calls[1].options.body, '{}');
  assert.deepEqual(JSON.parse(calls[2].options.body), bookingEmail(valid));
});
test('provider exceptions never retry or expose provider details', async () => {
  for (const failure of ['verify', 'quota', 'email']) {
    const { handler, calls } = fixture({ failure });
    const response = await handler(request());
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { code: 'unavailable' });
    assert.equal(calls.filter(x => x.stage === failure).length, 1);
    assert.equal(calls.at(-1).stage, failure);
  }
});
test('email success requires provider acceptance identifier', async () => {
  const { handler } = fixture({ email: {} });
  assert.equal((await handler(request())).status, 502);
});
