import { bookingPayload, isProductionOrigin, sendBooking } from '../services/booking.mjs';

const disabledMessage = 'Submissions are disabled in local and preview environments to protect production data.';
const failureMessage = 'Your request could not be confirmed. Please contact info@examteq.com before sending it again.';

function showStatus(status, message, kind = 'info') {
  status.textContent = message;
  status.classList.toggle('danger', kind === 'error');
  status.classList.toggle('success', kind === 'success');
  status.style.display = 'block';
}

export function setupBookingForm(form, status, type, origin, submit = payload => sendBooking(payload, { origin }), readData = form => Object.fromEntries(new FormData(form)), verification) {
  const fields = form.querySelector('fieldset');
  const button = form.querySelector('button[type=submit]');
  const originalLabel = button.textContent;
  const enabled = isProductionOrigin(origin);
  let busy = false;
  // Handle invalid input explicitly so the user always receives visible feedback.
  form.noValidate = true;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!enabled || busy) return;
    if (!form.reportValidity()) {
      showStatus(status, 'Please complete all required fields and check your email address.', 'error');
      return;
    }
    let payload;
    try {
      payload = bookingPayload(type, readData(form));
    } catch (error) {
      showStatus(status, error.message, 'error');
      status.scrollIntoView?.({ block: 'nearest' });
      return;
    }
    const token = verification?.takeToken();
    if (!token) {
      showStatus(status, 'Please complete verification before submitting.', 'error');
      status.scrollIntoView?.({ block: 'nearest' });
      return;
    }
    payload.turnstile_token = token;
    busy = true;
    fields.disabled = true;
    button.textContent = 'Sending…';
    showStatus(status, 'Sending your enquiry…');
    try {
      const result = await submit(payload);
      if (result === 'received') {
        const message = 'Thanks! Your enquiry has been received. We will contact you to discuss tuition and availability. This is not a confirmed place.';
        form.reset();
        form.querySelectorAll('select').forEach(select => { select.value = ''; });
        showStatus(status, message, 'success');
      } else if (result === 'verification_required') {
        showStatus(status, 'Security verification failed. Complete a new check and try again.', 'error');
      } else if (result === 'rate_limited') {
        showStatus(status, 'Enquiries are temporarily limited. Please email info@examteq.com or try later.', 'error');
      } else if (result === 'rejected') {
        showStatus(status, 'Your request was rejected. Check your details or email info@examteq.com.', 'error');
      } else {
        showStatus(status, failureMessage, 'error');
      }
    } catch {
      showStatus(status, failureMessage, 'error');
    } finally {
      verification.reset();
      fields.disabled = false;
      button.textContent = originalLabel;
      busy = false;
      status.scrollIntoView?.({ block: 'nearest' });
    }
  });
  fields.disabled = !enabled;
  if (!enabled) showStatus(status, disabledMessage);
}

// Preserve Netlify's native POST, honeypot, and thank-you redirect.
// Do not disable the fields on submit: native POST must include their values.
export function setupContactForm(form, status, origin, page = globalThis) {
  const fields = form.querySelector('fieldset');
  const button = form.querySelector('button[type=submit]');
  const originalLabel = button.textContent;
  const enabled = isProductionOrigin(origin);
  let busy = false;
  form.addEventListener('submit', event => {
    if (!enabled || busy || !form.reportValidity()) {
      event.preventDefault();
      return;
    }
    // Native HTML required validation permits whitespace-only text.
    for (const name of ['name', 'message']) {
      if (!form.elements.namedItem(name).value.trim()) {
        event.preventDefault();
        showStatus(status, 'Please enter your name and message.', 'error');
        form.elements.namedItem(name).focus();
        return;
      }
    }
    busy = true;
    button.disabled = true;
    button.textContent = 'Sending…';
    showStatus(status, 'Sending your message…');
  });
  page.addEventListener('pageshow', event => {
    if (!event.persisted || !enabled) return;
    busy = false;
    button.disabled = false;
    button.textContent = originalLabel;
    status.textContent = '';
    status.style.display = 'none';
  });
  fields.disabled = !enabled;
  button.disabled = !enabled;
  if (!enabled) showStatus(status, disabledMessage);
}
