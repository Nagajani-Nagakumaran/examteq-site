import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bookingPayload, isProductionOrigin, sendBooking } from '../js/services/booking.mjs';
import { setupBookingForm, setupContactForm } from '../js/features/forms-ui.mjs';

const origin = 'https://examteq.com';
const data = { student: ' Test Student ', email: ' test@example.invalid ', phone: ' 01234567890 ', year: 'Year 4', subject: 'Maths', notes: ' Example note ' };
const payload = bookingPayload('teaching', data);
const verifiedPayload = { ...payload, turnstile_token: 'test-token' };
const verification = () => ({ takeToken: () => 'test-token', reset() {} });
const event = () => ({ prevented: false, preventDefault() { this.prevented = true; } });
function fixture() {
  const fields = { disabled: true }, button = { textContent: 'Send', disabled: false };
  const status = { textContent: '', style: {}, classList: { toggle() {} } };
  const select = { value: 'Year 4' }, handlers = {}, pageHandlers = {};
  const elements = { name: { value: 'Test Parent', focus() {} }, message: { value: 'Test message', focus() {} } };
  const form = { resets: 0, valid: true, reportValidity() { return this.valid; }, reset() { this.resets++; },
    querySelector: selector => selector === 'fieldset' ? fields : button,
    querySelectorAll: () => [select], elements: { namedItem: name => elements[name] },
    addEventListener(type, fn) { handlers[type] = fn; } };
  return { fields, button, status, select, handlers, form, elements, pageHandlers,
    page: { addEventListener(type, fn) { pageHandlers[type] = fn; } } };
}

test('enquiry payloads minimise personal information and support all three subjects', () => {
  assert.deepEqual(payload, { type: 'teaching', student_name: 'Test Student', email: 'test@example.invalid', phone: '01234567890', year_group: 'Year 4', subject: 'Maths', notes: 'Example note' });
  for (const subject of ['English', 'Maths', 'English and Maths']) {
    assert.deepEqual(bookingPayload('teaching', { ...data, subject, parent: 'Do not send', day: 'Do not send', time: 'Do not send' }), { ...payload, subject });
  }
  assert.deepEqual(bookingPayload('paper_class', data), { ...payload, type: 'paper_class', year_group: 'Year 5', subject: 'Not applicable' });
});
test('invalid enquiry values are rejected before sending', () => {
  for (const invalid of [{ student: '' }, { student: 'x'.repeat(101) }, { email: 'invalid' }, { phone: ' ' }, { phone: '123' }, { phone: 'not a number' }, { year: 'Year 7' }, { subject: 'Other' }, { notes: 'x'.repeat(1001) }, { notes: 'invalid\x00note' }]) {
    assert.throws(() => bookingPayload('teaching', { ...data, ...invalid }));
  }
  assert.throws(() => bookingPayload('wrong', data));
  assert.throws(() => bookingPayload('paper_class', { ...data, email: '' }));
});
test('multiline optional notes are normalised without changing the subject', () => {
  assert.equal(bookingPayload('teaching', { ...data, notes: 'First line\r\nSecond line\nThird line' }).notes, 'First line Second line Third line');
  assert.equal(bookingPayload('teaching', { ...data, notes: '' }).notes, '');
});
test('development origins cannot make booking requests', async () => {
  for (const host of ['http://localhost:8000', 'http://127.0.0.1:8000', 'https://preview.example.invalid', 'https://examteq.com.example.invalid', 'http://examteq.com']) {
    assert.equal(isProductionOrigin(host), false);
    assert.equal(await sendBooking(payload, { origin: host, fetcher: () => assert.fail('unexpected network') }), 'disabled');
  }
  assert.ok(isProductionOrigin(origin));
  assert.ok(isProductionOrigin('https://www.examteq.com'));
});
test('booking service preserves POST contract and reports HTTP outcomes', async () => {
  for (const [status, result] of [[200, 'received'], [201, 'unknown'], [400, 'rejected'], [429, 'rate_limited'], [500, 'unknown']]) {
    assert.equal(await sendBooking(verifiedPayload, { origin, fetcher: async (url, options) => {
      assert.equal(url, 'https://iieibaeihyeowbdtlcyo.supabase.co/functions/v1/submit-booking');
      assert.equal(options.method, 'POST');
      assert.deepEqual(JSON.parse(options.body), verifiedPayload);
      assert.equal(options.headers['Content-Type'], 'application/json');
      return { status, json: async () => ({ code: 'received' }) };
    } }), result);
  }
});
test('network and timeout outcomes remain unconfirmed with no automatic retry', async () => {
  let calls = 0;
  assert.equal(await sendBooking(verifiedPayload, { origin, fetcher: async () => { calls++; throw new Error('network'); } }), 'unknown');
  assert.equal(await sendBooking(verifiedPayload, { origin, timeoutMs: 5, fetcher: (_, { signal }) => new Promise((_, reject) => {
    calls++; signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }) }), 'unknown');
  assert.equal(calls, 2);
});
test('booking UI prevents concurrent submissions and resets only on success', async () => {
  const f = fixture(); let finish, calls = 0;
  setupBookingForm(f.form, f.status, 'teaching', origin, () => { calls++; return new Promise(resolve => { finish = resolve; }); }, () => data, verification());
  const first = f.handlers.submit(event());
  assert.equal(f.fields.disabled, true);
  await f.handlers.submit(event()); assert.equal(calls, 1);
  finish('received'); await first;
  assert.equal(f.form.resets, 1); assert.equal(f.select.value, ''); assert.equal(f.fields.disabled, false);
  const second = f.handlers.submit(event()); finish('unknown'); await second;
  assert.equal(f.form.resets, 1); assert.match(f.status.textContent, /could not be confirmed/);
});
test('booking UI blocks local submissions and invalid production input', async () => {
  for (const host of ['http://localhost:8000', origin]) {
    const f = fixture();
    setupBookingForm(f.form, f.status, 'teaching', host, () => assert.fail('unexpected request'), () => ({ ...data, student: ' ' }), verification());
    const e = event(); await f.handlers.submit(e); assert.ok(e.prevented);
    assert.equal(f.fields.disabled, host !== origin);
    assert.equal(f.form.resets, 0);
  }
});
test('contact preserves native POST and blocks repeated or local submissions', () => {
  const f = fixture(); setupContactForm(f.form, f.status, origin, f.page);
  const first = event(); f.handlers.submit(first); assert.equal(first.prevented, false);
  assert.equal(f.fields.disabled, false); assert.equal(f.button.disabled, true);
  const second = event(); f.handlers.submit(second); assert.equal(second.prevented, true);
  f.pageHandlers.pageshow({ persisted: true }); assert.equal(f.button.disabled, false);
  const local = fixture(); setupContactForm(local.form, local.status, 'http://localhost:8000', local.page);
  const e = event(); local.handlers.submit(e); assert.ok(e.prevented); assert.equal(local.fields.disabled, true);
});
test('contact rejects whitespace-only required text before native POST', () => {
  const f = fixture(); setupContactForm(f.form, f.status, origin, f.page); f.elements.message.value = '  ';
  const e = event(); f.handlers.submit(e); assert.ok(e.prevented); assert.equal(f.button.disabled, false);
});
test('form markup is initially disabled and retains Netlify detection fields', () => {
  const book = readFileSync(new URL('../book.html', import.meta.url), 'utf8');
  const contact = readFileSync(new URL('../contact.html', import.meta.url), 'utf8');
  assert.equal([...book.matchAll(/<fieldset disabled/g)].length, 2);
  assert.match(contact, /method="POST" data-netlify="true" netlify-honeypot="bot-field" action="thankyou.html"/);
  assert.match(contact, /name="form-name" value="contact"/);
  assert.match(contact, /name="bot-field"/);
  assert.match(contact, /<fieldset disabled/);
  assert.match(book, /forms-page\.mjs/); assert.match(contact, /forms-page\.mjs/);
});

test('booking service requires a token and confirms only explicit backend acceptance', async () => {
  for (const token of [undefined, '', ' ', 'x'.repeat(2049)]) {
    assert.equal(await sendBooking({ ...payload, turnstile_token: token }, { origin, fetcher: () => assert.fail('unexpected network') }), 'verification_required');
  }
  for (const [status, code, expected] of [[200, 'unexpected', 'unknown'], [403, 'verification_failed', 'verification_required'], [403, 'origin_not_allowed', 'rejected']]) {
    assert.equal(await sendBooking(verifiedPayload, { origin, fetcher: async () => ({ status, json: async () => ({ code }) }) }), expected);
  }
});

test('booking form requires a fresh token, preserves input on failure and resets verification after each attempt', async () => {
  const f = fixture(); let token = '', calls = 0, resets = 0;
  setupBookingForm(f.form, f.status, 'teaching', origin, async request => {
    calls++; assert.equal(request.turnstile_token, 'fresh-token'); return 'verification_required';
  }, () => data, { takeToken() { const value = token; token = ''; return value; }, reset() { resets++; } });
  await f.handlers.submit(event()); assert.equal(calls, 0); assert.match(f.status.textContent, /Please complete verification/);
  token = 'fresh-token'; await f.handlers.submit(event());
  assert.equal(calls, 1); assert.equal(resets, 1); assert.equal(f.form.resets, 0); assert.equal(f.fields.disabled, false);
  await f.handlers.submit(event()); assert.equal(calls, 1);
});

test('all booking forms include independent verification containers and status regions', () => {
  const book = readFileSync(new URL('../book.html', import.meta.url), 'utf8');
  for (const id of ['teaching', 'paper']) {
    const form = book.match(new RegExp(`<form id="form-${id}"[\\s\\S]*?</form>`))[0];
    assert.match(form, /data-booking-verification/);
    assert.match(form, /data-verification-status role="status"/);
  }
});


test('public enquiry forms request student names and parent contact details without scheduling fields', () => {
  const book = readFileSync(new URL('../book.html', import.meta.url), 'utf8');
  assert.doesNotMatch(book, /name="(?:parent|day|time|preferred_slot)"/);
  assert.doesNotMatch(book, /Please do not include your child’s name/);
  for (const id of ['teaching', 'paper']) {
    const form = book.match(new RegExp(`<form id="form-${id}"[\\s\\S]*?</form>`))[0];
    assert.match(form, /<label[^>]*>Student Name<\/label>/);
    assert.match(form, /name="student" maxlength="100" required/);
    assert.match(form, /<label[^>]*>Email<\/label>/);
    assert.match(form, /<label[^>]*>Phone Number<\/label>/);
    assert.match(form, /placeholder="Please let us know about any tuition requirements\."/);
    assert.match(form, /<button type="submit"[\s\S]*?<\/fieldset>\s*<p id="[^"]+-status"/);
  }
  assert.match(book, /<label[^>]*>Year Group<\/label>/);
  assert.match(book, /<option>English and Maths<\/option>/);
  assert.match(book, /does not guarantee a place/);
  for (const file of ['book.html', 'index.html', 'mock-exams.html']) {
    const html = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(html, /\b(?:Saturday|Monday|Wednesday|Friday)\b|[?&](?:day|time)=|\b(?:5|6|7)\s*pm\b|17%3A00|19%3A00/i);
  }
});

test('public signup page offers an enquiry instead of self-registration', () => {
  const signup = readFileSync(new URL('../Signup.html', import.meta.url), 'utf8');
  const login = readFileSync(new URL('../login.html', import.meta.url), 'utf8');
  assert.match(signup, /Membership is by invitation/);
  assert.doesNotMatch(signup, /data-auth-page="signup"|<form|type="password"/);
  assert.match(login, /href="\/book.html">Enquire About Joining/);
});


test('invalid enquiry submissions show feedback without consuming verification or sending', async () => {
  const f = fixture();
  f.form.valid = false;
  setupBookingForm(f.form, f.status, 'teaching', origin, () => assert.fail('unexpected request'), () => assert.fail('unexpected read'), { takeToken() { assert.fail('unexpected token consumption'); } });
  assert.equal(f.form.noValidate, true);
  const e = event();
  await f.handlers.submit(e);
  assert.ok(e.prevented);
  assert.equal(f.status.style.display, 'block');
  assert.match(f.status.textContent, /Please complete all required fields/);
  assert.equal(f.fields.disabled, false);
});


test('removed waiting list is not rendered or accepted by the client', () => {
  assert.throws(() => bookingPayload('waiting_list', data), /Invalid enquiry type/);
  const book = readFileSync(new URL('../book.html', import.meta.url), 'utf8');
  assert.deepEqual([...book.matchAll(/<form id="form-([^"]+)"/g)].map(match => match[1]), ['teaching', 'paper']);
  assert.doesNotMatch(book, /id="(?:tab|panel|form)-wait"/);
  for (const file of ['book.html', 'index.html', 'mock-exams.html', 'services.html']) {
    const html = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(html, /href="[^"]*(?:type=waitlist|waitlist=true)/i);
  }
});
