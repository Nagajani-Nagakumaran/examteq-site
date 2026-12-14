const origins = new Set(['https://examteq.com', 'https://www.examteq.com']);
const labels = new Map([['teaching', 'Teaching lesson'], ['paper_class', 'Year 5 paper class'], ['waiting_list', 'Waiting list']]);
const days = ['Saturday', 'Monday', 'Wednesday', 'Friday'];
const fields = ['type', 'student_name', 'parent_name', 'email', 'phone', 'year_group', 'preferred_slot', 'notes', 'turnstile_token'];
const maxBody = 8192;
const oversized = Symbol('oversized');
const clean = (value, limit, required = true) => {
  if (typeof value !== 'string' || value.length > limit || /[\x00-\x1f\x7f]/.test(value)) throw new Error('invalid');
  const result = value.trim();
  if (required && !result) throw new Error('invalid');
  return result;
};

export function validateBooking(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !fields.includes(key))) throw new Error('invalid');
  const type = clean(input.type, 20);
  if (!labels.has(type)) throw new Error('invalid');
  const student_name = clean(input.student_name, 100), parent_name = clean(input.parent_name, 100);
  const email = clean(input.email, 254), phone = clean(input.phone, 40);
  if (!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(email) || !/^\+?[\d ().-]+$/.test(phone) || phone.replace(/\D/g, '').length < 7 || phone.replace(/\D/g, '').length > 15) throw new Error('invalid');
  const year_group = clean(input.year_group, 12), preferred_slot = clean(input.preferred_slot, 40);
  const teaching = type === 'teaching';
  const times = teaching ? ['5:00–6:00pm', '6:00–7:00pm'] : ['5:00–7:00pm'];
  if (!(teaching ? ['Year 3', 'Year 4', 'Year 5', 'Year 6'] : ['Year 5']).includes(year_group) || !days.some(day => times.some(time => preferred_slot === `${day} ${time}`))) throw new Error('invalid');
  const notes = clean(input.notes, 1000, false);
  if (teaching && !/(?:^| \| )Subject: (English|Maths)$/.test(notes)) throw new Error('invalid');
  const turnstile_token = clean(input.turnstile_token, 2048);
  return { type, student_name, parent_name, email, phone, year_group, preferred_slot, notes, turnstile_token };
}

async function readBody(request) {
  const declared = request.headers.get('content-length');
  if (declared !== null && Number(declared) > maxBody) return oversized;
  const reader = request.body?.getReader();
  if (!reader) throw new Error('invalid');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0, text = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBody) { await reader.cancel(); return oversized; }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally { reader.releaseLock(); }
}

export function bookingEmail(data) {
  return {
    from: 'ExamTeq Bookings <no-reply@examteq.com>',
    to: ['info@examteq.com'],
    reply_to: data.email,
    subject: `ExamTeq enquiry — ${labels.get(data.type)}`,
    text: [
      `Booking type: ${labels.get(data.type)}`, `Parent: ${data.parent_name}`,
      `Email: ${data.email}`, `Phone: ${data.phone}`, `Student: ${data.student_name}`,
      `Year group: ${data.year_group}`, `Preferred slot: ${data.preferred_slot}`,
      `Notes: ${data.notes || 'None'}`,
    ].join('\n'),
  };
}

// All network calls are injectable; no real email is needed for regression tests.
export function createBookingHandler({ turnstileSecret, resendKey, supabaseUrl, supabaseKey, fetcher = fetch } = {}) {
  return async request => {
    const origin = request.headers.get('origin');
    const headers = { 'Cache-Control': 'no-store', 'Vary': 'Origin' };
    if (origins.has(origin)) Object.assign(headers, {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'content-type',
    });
    const reply = (status, code) => Response.json({ code }, { status, headers });
    if (!origins.has(origin)) return reply(403, 'origin_not_allowed');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405, 'method_not_allowed');
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply(415, 'unsupported_media_type');
    let data;
    try {
      const input = await readBody(request);
      if (input === oversized) return reply(413, 'body_too_large');
      data = validateBooking(input);
    } catch { return reply(400, 'invalid_booking'); }
    if (!turnstileSecret || !resendKey || !supabaseUrl || !supabaseKey) return reply(503, 'unavailable');
    try {
      // Origin headers can be forged. Verification must happen server-side.
      const verification = await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret: turnstileSecret, response: data.turnstile_token }), signal: AbortSignal.timeout(4000),
      });
      if (!verification.ok) return reply(503, 'unavailable');
      const result = await verification.json();
      if (result.success !== true || result.action !== 'booking' || result.hostname !== new URL(origin).hostname) return reply(403, 'verification_failed');
      const quotaHeaders = { 'Content-Type': 'application/json', apikey: supabaseKey };
      // New secret keys are API keys, not JWTs; legacy service-role keys are JWTs.
      if (!supabaseKey.startsWith('sb_secret_')) quotaHeaders.Authorization = `Bearer ${supabaseKey}`;
      const quota = await fetcher(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/reserve_booking_quota`, {
        method: 'POST', headers: quotaHeaders, body: '{}', signal: AbortSignal.timeout(3000),
      });
      if (!quota.ok) return reply(503, 'unavailable');
      const reserved = await quota.json();
      if (reserved === false) return reply(429, 'rate_limited');
      if (reserved !== true) return reply(503, 'unavailable');
      const email = await fetcher('https://api.resend.com/emails', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${resendKey}` },
        body: JSON.stringify(bookingEmail(data)), signal: AbortSignal.timeout(5000),
      });
      if (!email.ok) return reply(502, 'delivery_unconfirmed');
      const accepted = await email.json();
      if (typeof accepted.id !== 'string' || !accepted.id) return reply(502, 'delivery_unconfirmed');
      // Accepted by the provider, not proof of inbox delivery.
      return reply(200, 'received');
    } catch { return reply(503, 'unavailable'); }
  };
}
