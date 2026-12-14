const endpoint = 'https://iieibaeihyeowbdtlcyo.supabase.co/functions/v1/submit-booking';
const types = new Set(['teaching', 'paper_class', 'waiting_list']);
const days = new Set(['Saturday', 'Monday', 'Wednesday', 'Friday']);
const years = new Set(['Year 3', 'Year 4', 'Year 5', 'Year 6']);
const subjects = new Set(['English', 'Maths']);
const teachingTimes = new Set(['5:00–6:00pm', '6:00–7:00pm']);
const clean = value => typeof value === 'string' ? value.trim() : '';

// A development safeguard, not a substitute for server-side authorisation.
export function isProductionOrigin(origin) {
  return origin === 'https://examteq.com' || origin === 'https://www.examteq.com';
}

export function bookingPayload(type, data) {
  if (!types.has(type)) throw new Error('Invalid booking type.');
  const teaching = type === 'teaching';
  const student = clean(data.student), parent = clean(data.parent);
  const email = clean(data.email), phone = clean(data.phone);
  if (!student || !parent || !/^[^\s@]+@[^\s@]+$/.test(email) || !phone) {
    throw new Error('Enter the required names, email address and phone number.');
  }
  if (!days.has(data.day) || !(teaching ? teachingTimes.has(data.time) : data.time === '5:00–7:00pm')) {
    throw new Error('Select an available day and time.');
  }
  if (teaching && (!years.has(data.year) || !subjects.has(data.subject))) {
    throw new Error('Select a year group and subject.');
  }
  return {
    type, student_name: student, parent_name: parent, email, phone,
    year_group: teaching ? data.year : 'Year 5',
    preferred_slot: `${data.day} ${data.time}`,
    notes: [clean(data.notes), teaching ? `Subject: ${data.subject}` : ''].filter(Boolean).join(' | ')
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
