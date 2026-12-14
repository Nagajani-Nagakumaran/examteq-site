import { setupBookingForm, setupContactForm } from './forms-ui.mjs';
import { isProductionOrigin } from '../services/booking.mjs';
import { createVerification } from '../services/turnstile.mjs';

const verifications = [];
for (const [id, type] of [['teaching', 'teaching'], ['paper', 'paper_class'], ['wait', 'waiting_list']]) {
  const form = document.getElementById(`form-${id}`);
  if (!form) continue;
  const verification = createVerification(form.querySelector('[data-booking-verification]'), form.querySelector('[data-verification-status]'));
  setupBookingForm(form, document.getElementById(`${id}-status`), type, location.origin, undefined, undefined, verification);
  verifications.push({ form, verification });
}
// Render only when a panel is shown, including URL-selected initial panels.
if (verifications.length && isProductionOrigin(location.origin)) {
  const startVisible = () => {
    for (const { form, verification } of verifications) {
      if (form.closest('.panel').classList.contains('active')) verification.start();
    }
  };
  document.querySelectorAll('.tab-btn').forEach(tab => tab.addEventListener('click', startVisible));
  startVisible();
}
const contact = document.getElementById('contact-form');
if (contact) setupContactForm(contact, document.getElementById('contact-status'), location.origin, window);
