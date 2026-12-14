import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bookingPayload, isProductionOrigin, sendBooking } from '../js/services/booking.mjs';
import { setupBookingForm, setupContactForm } from '../js/features/forms-ui.mjs';

const origin = 'https://examteq.com';
const data = { student: ' Test Student ', parent: ' Test Parent ', email: ' test@example.invalid ', phone: ' 01234567890 ', day: 'Monday', time: '5:00–6:00pm', year: 'Year 4', subject: 'Maths', notes: ' Example note ' };
const payload = bookingPayload('teaching', data);
const event = () => ({ prevented: false, preventDefault() { this.prevented = true; } });
function fixture() {
  const fields = { disabled: true }, button = { textContent: 'Send', disabled: false };
  const status = { textContent: '', style: {}, classList: { toggle() {} } };
  const select = { value: 'Monday' }, handlers = {}, pageHandlers = {};
  const elements = { name: { value: 'Test Parent', focus() {} }, message: { value: 'Test message', focus() {} } };
  const form = { resets: 0, valid: true, reportValidity() { return this.valid; }, reset() { this.resets++; },
    querySelector: selector => selector === 'fieldset' ? fields : button,
    querySelectorAll: () => [select], elements: { namedItem: name => elements[name] },
    addEventListener(type, fn) { handlers[type] = fn; } };
  return { fields, button, status, select, handlers, form, elements, pageHandlers,
    page: { addEventListener(type, fn) { pageHandlers[type] = fn; } } };
}

test('booking payload preserves all three existing endpoint contracts', () => {
  assert.deepEqual(payload, { type: 'teaching', student_name: 'Test Student', parent_name: 'Test Parent', email: 'test@example.invalid', phone: '01234567890', year_group: 'Year 4', preferred_slot: 'Monday 5:00–6:00pm', notes: 'Example note | Subject: Maths' });
  for (const type of ['paper_class', 'waiting_list']) {
    assert.deepEqual(bookingPayload(type, { ...data, time: '5:00–7:00pm' }), { ...payload, type, year_group: 'Year 5', preferred_slot: 'Monday 5:00–7:00pm', notes: 'Example note' });
  }
});
test('invalid booking values are rejected before sending', () => {
  for (const invalid of [{ student: ' ' }, { parent: '' }, { email: 'invalid' }, { phone: ' ' }, { day: 'Sunday' }, { time: '7pm' }, { year: 'Year 7' }, { subject: 'Other' }]) {
    assert.throws(() => bookingPayload('teaching', { ...data, ...invalid }));
  }
  assert.throws(() => bookingPayload('wrong', data));
  assert.throws(() => bookingPayload('paper_class', data));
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
  for (const [status, result] of [[200, 'received'], [201, 'received'], [400, 'rejected'], [500, 'unknown']]) {
    assert.equal(await sendBooking(payload, { origin, fetcher: async (url, options) => {
      assert.match(url, /\/functions\/v1\/submit-booking$/);
      assert.equal(options.method, 'POST');
      assert.deepEqual(JSON.parse(options.body), payload);
      assert.equal(options.headers['Content-Type'], 'application/json');
      return { ok: status < 300, status };
    } }), result);
  }
});
test('network and timeout outcomes remain unconfirmed with no automatic retry', async () => {
  let calls = 0;
  assert.equal(await sendBooking(payload, { origin, fetcher: async () => { calls++; throw new Error('network'); } }), 'unknown');
  assert.equal(await sendBooking(payload, { origin, timeoutMs: 5, fetcher: (_, { signal }) => new Promise((_, reject) => {
    calls++; signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }) }), 'unknown');
  assert.equal(calls, 2);
});
test('booking UI prevents concurrent submissions and resets only on success', async () => {
  const f = fixture(); let finish, calls = 0;
  setupBookingForm(f.form, f.status, 'teaching', origin, () => { calls++; return new Promise(resolve => { finish = resolve; }); }, () => data);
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
    setupBookingForm(f.form, f.status, 'teaching', host, () => assert.fail('unexpected request'), () => ({ ...data, student: ' ' }));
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
  assert.equal([...book.matchAll(/<fieldset disabled/g)].length, 3);
  assert.match(contact, /method="POST" data-netlify="true" netlify-honeypot="bot-field" action="thankyou.html"/);
  assert.match(contact, /name="form-name" value="contact"/);
  assert.match(contact, /name="bot-field"/);
  assert.match(contact, /<fieldset disabled/);
  assert.match(book, /forms-page\.mjs/); assert.match(contact, /forms-page\.mjs/);
});
