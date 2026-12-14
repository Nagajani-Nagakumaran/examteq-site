import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingPayload } from '../js/services/booking.mjs';
import { createBookingHandler, validateBooking, bookingEmail, acknowledgementEmail } from '../supabase/functions/submit-booking/handler.mjs';

const origin = 'https://examteq.com';
const form = { student: 'Test Student', email: 'test@example.invalid', phone: '01234567890', year: 'Year 4', subject: 'Maths', notes: 'Example' };
const valid = { ...bookingPayload('teaching', form), turnstile_token: 'synthetic-token' };
const config = { turnstileSecret: 'fake-secret', resendKey: 'fake-resend', supabaseUrl: 'https://example.invalid', supabaseKey: 'sb_secret_fake' };
const request = (data = valid, options = {}) => new Request('https://example.invalid/booking', {
  method: 'POST', headers: { origin, 'Content-Type': 'application/json' }, body: JSON.stringify(data), ...options,
});
function fixture({ verification = { success: true, hostname: 'examteq.com', action: 'booking' }, quota = true, email = { id: 'fake-id' }, acknowledgement = { id: 'fake-ack-id' }, acknowledgementStatus = 200, failure } = {}) {
  const calls = [], warnings = [];
  const fetcher = async (url, options) => {
    const stage = url.includes('siteverify') ? 'verify' : url.includes('/rpc/') ? 'quota' : calls.some(call => call.stage === 'email') ? 'acknowledgement' : 'email';
    calls.push({ stage, url, options });
    if (failure === stage) throw new Error('provider internal details');
    if (stage === 'acknowledgement') return Response.json(acknowledgement, { status: acknowledgementStatus });
    return Response.json(stage === 'verify' ? verification : stage === 'quota' ? quota : email);
  };
  return { calls, warnings, handler: createBookingHandler({ ...config, fetcher, warn: message => warnings.push(message) }), fetcher };
}

test('backend accepts the new enquiry payload for every supported type', () => {
  for (const type of ['teaching', 'paper_class']) {
    const data = { ...bookingPayload(type, form), turnstile_token: 'synthetic-token' };
    assert.deepEqual(validateBooking(data), data);
  }
});
test('backend rejects invalid fields, control characters, and unexpected recipients', () => {
  for (const changes of [{ type: 'other' }, { parent_name: 'Unexpected parent name' }, { student_name: 'a'.repeat(101) }, { student_name: '' }, { email: 'x\ny@example.invalid' }, { email: 'a@example.invalid,b@example.invalid' }, { phone: 'not a number' }, { year_group: 'Year 7' }, { preferred_slot: 'Sunday 5:00–6:00pm' }, { subject: 'Science' }, { notes: 'x'.repeat(1001) }, { turnstile_token: '' }, { to: 'attacker@example.invalid' }]) {
    assert.throws(() => validateBooking({ ...valid, ...changes }));
  }
});
test('backend email has fixed recipient and subject; untrusted text is not HTML', () => {
  const email = bookingEmail({ ...valid, notes: '<script>example</script>' });
  assert.deepEqual(email.to, ['info@examteq.com']);
  assert.equal(email.reply_to, valid.email);
  assert.equal(email.subject, 'ExamTeq enquiry — Teaching lesson');
  assert.match(email.text, /<script>example<\/script>/);
  assert.equal(email.html, undefined);
  assert.ok(!email.text.includes(valid.turnstile_token));
  assert.doesNotMatch(email.text, /Parent:|Preferred slot:/);
  assert.match(email.text, /Student: Test Student/);
  assert.match(email.text, /Parent \/ Guardian Email: test@example.invalid/);
  assert.match(email.text, /Subject: Maths/);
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
test('successful request verifies token, reserves quota and sends admin and acknowledgement emails in order', async () => {
  const { handler, calls } = fixture();
  const response = await handler(request());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { code: 'received' });
  assert.deepEqual(calls.map(x => x.stage), ['verify', 'quota', 'email', 'acknowledgement']);
  assert.deepEqual(JSON.parse(calls[0].options.body), { secret: config.turnstileSecret, response: valid.turnstile_token });
  assert.equal(calls[1].options.headers.apikey, config.supabaseKey);
  assert.equal(calls[1].options.headers.Authorization, undefined);
  assert.equal(calls[1].options.body, '{}');
  assert.deepEqual(JSON.parse(calls[2].options.body), bookingEmail(valid));
  assert.deepEqual(JSON.parse(calls[3].options.body), acknowledgementEmail(valid));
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
  const { handler, calls } = fixture({ email: {} });
  assert.equal((await handler(request())).status, 502);
  assert.deepEqual(calls.map(x => x.stage), ['verify', 'quota', 'email']);
});


test('backend rejects legacy fields and mismatched subjects or years before external calls', async () => {
  const { handler, calls } = fixture();
  const both = { ...valid, subject: 'English and Maths' };
  assert.deepEqual(validateBooking(both), both);
  for (const changes of [{ parent_name: 'Not collected' }, { preferred_slot: 'Not collected' }, { type: 'paper_class', year_group: 'Year 4', subject: 'Not applicable' }, { type: 'paper_class', year_group: 'Year 5', subject: 'Maths' }]) {
    assert.equal((await handler(request({ ...valid, ...changes }))).status, 400);
  }
  assert.equal(calls.length, 0);
});


test('retired waiting-list submissions are rejected before verification, quota or email', async () => {
  const { handler, calls } = fixture();
  const retired = { ...valid, type: 'waiting_list', year_group: 'Year 5', subject: 'Not applicable' };
  assert.throws(() => validateBooking(retired));
  const response = await handler(request(retired));
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { code: 'invalid_booking' });
  assert.equal(calls.length, 0);
});


test('acknowledgement is fixed text with no student, phone, notes, token or timetable details', () => {
  const email = acknowledgementEmail(valid);
  assert.deepEqual(email.to, [valid.email]);
  assert.equal(email.reply_to, 'info@examteq.com');
  assert.equal(email.subject, 'Thank you for your ExamTeq enquiry');
  assert.equal(email.html, undefined);
  for (const value of [valid.student_name, valid.phone, valid.notes, valid.turnstile_token, valid.year_group, valid.subject]) {
    assert.ok(!email.text.includes(value));
  }
  assert.match(email.text, /does not confirm a place/);
  assert.deepEqual(acknowledgementEmail({ ...valid, student_name: '<script>injected</script>', notes: 'malicious message' }), email);
});

test('acknowledgement failure never changes accepted enquiry status or retries email', async () => {
  for (const options of [{ failure: 'acknowledgement' }, { acknowledgementStatus: 429 }, { acknowledgementStatus: 500 }, { acknowledgement: {} }, { acknowledgement: null }]) {
    const { handler, calls, warnings } = fixture(options);
    const response = await handler(request());
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { code: 'received' });
    assert.deepEqual(calls.map(x => x.stage), ['verify', 'quota', 'email', 'acknowledgement']);
    assert.deepEqual(warnings, ['Enquiry acknowledgement not confirmed.']);
  }
});

test('both supported enquiry types acknowledge only the validated contact address', async () => {
  for (const type of ['teaching', 'paper_class']) {
    const { handler, calls, warnings } = fixture();
    const data = { ...bookingPayload(type, form), turnstile_token: 'synthetic-token' };
    assert.equal((await handler(request(data))).status, 200);
    assert.deepEqual(JSON.parse(calls[3].options.body).to, [data.email]);
    assert.deepEqual(warnings, []);
  }
});
