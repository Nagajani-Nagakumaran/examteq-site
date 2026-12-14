import { setupBookingForm, setupContactForm } from './forms-ui.mjs';

for (const [id, type] of [['teaching', 'teaching'], ['paper', 'paper_class'], ['wait', 'waiting_list']]) {
  const form = document.getElementById(`form-${id}`);
  if (form) setupBookingForm(form, document.getElementById(`${id}-status`), type, location.origin);
}
const contact = document.getElementById('contact-form');
if (contact) setupContactForm(contact, document.getElementById('contact-status'), location.origin, window);
