import { isProductionOrigin, SUPABASE_URL } from './site-config.mjs';

export { isProductionOrigin };
const endpoint = `${SUPABASE_URL}/functions/v1/submit-booking`;
const types = new Set(['teaching', 'paper_class']);
const years = new Set(['Year 3', 'Year 4', 'Year 5', 'Year 6']);
const subjects = new Set(['English', 'Maths', 'English and Maths']);
const clean = value => typeof value === 'string' ? value.trim() : '';
const singleLine = value => !/[\x00-\x1f\x7f]/.test(value);
const emailPattern = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;

export function bookingPayload(type, data) {
  if (!types.has(type)) throw new Error('Invalid enquiry type.');
  const teaching = type === 'teaching';
  const student = clean(data.student), email = clean(data.email), phone = clean(data.phone);
  const notes = clean(data.notes).replace(/\r\n|\r|\n/g, ' ');
  if (!student || student.length > 100 || !singleLine(student) || email.length > 254 || !emailPattern.test(email) || phone.length > 40 || !/^\+?[\d ().-]+$/.test(phone) || phone.replace(/\D/g, '').length < 7 || phone.replace(/\D/g, '').length > 15) {
    throw new Error('Enter the student’s name and a valid parent or guardian email address and phone number.');
  }
  if (teaching && (!years.has(data.year) || !subjects.has(data.subject))) {
    throw new Error('Select a year group and subject.');
  }
  if (notes.length > 1000 || !singleLine(notes)) throw new Error('Please use up to 1,000 characters in your notes, without unsupported characters.');
  return {
    type, student_name: student, email, phone,
    year_group: teaching ? data.year : 'Year 5',
    subject: teaching ? data.subject : 'Not applicable', notes
  };
}

// Only a confirmed HTTP success is reported as received. Never retry automatically:
// a timed-out request may already have reached the server.
export async function sendBooking(payload, { origin, fetcher = globalThis.fetch, timeoutMs = 15000 } = {}) {
  if (!isProductionOrigin(origin)) return 'disabled';
  if (typeof payload?.turnstile_token !== 'string' || !payload.turnstile_token.trim() || payload.turnstile_token.length > 2048) return 'verification_required';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: controller.signal
    });
    if (response.status === 200) {
      return (await response.json()).code === 'received' ? 'received' : 'unknown';
    }
    if (response.status === 429) return 'rate_limited';
    if (response.status === 403 && (await response.json()).code === 'verification_failed') return 'verification_required';
    return response.status >= 400 && response.status < 500 ? 'rejected' : 'unknown';
  } catch {
    return 'unknown';
  } finally {
    clearTimeout(timer);
  }
}
