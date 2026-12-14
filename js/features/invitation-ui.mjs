export function setupInvitationPage(document, service) {
  const $ = id => document.getElementById(id);
  const form = $('invitationForm'), submit = $('invitationSubmit');
  const password = $('newPassword'), confirm = $('confirmPassword');
  const status = $('invitationStatus'), error = $('invitationError');
  let busy = false, finished = false;
  form.hidden = false; submit.disabled = false;
  status.textContent = '';
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || finished || !form.reportValidity()) return;
    error.textContent = ''; status.textContent = '';
    if (password.value.length < 8 || password.value !== confirm.value) {
      error.textContent = 'Enter matching passwords of at least eight characters.'; return;
    }
    busy = true; submit.disabled = true;
    status.textContent = 'Activating your account…';
    try {
      const result = await service.activate(password.value);
      status.textContent = '';
      if (result === 'activated') {
        finished = true; form.hidden = true;
        password.value = ''; confirm.value = '';
        status.textContent = 'Your password has been created. You can now log in. Membership access is subject to ExamTeq approval.';
      } else if (['invalid-link', 'session-unavailable', 'unavailable'].includes(result)) {
        finished = true; form.hidden = true;
        password.value = ''; confirm.value = '';
        error.textContent = 'This invitation could not be completed. If you have already accepted it, use Forgot password on the login page, or contact info@examteq.com for help.';
      } else {
        error.textContent = 'Unable to set your password. Please try again, or contact info@examteq.com for help.';
      }
    } catch {
      status.textContent = '';
      error.textContent = 'Unable to activate your account. Please try again.';
    } finally { busy = false; submit.disabled = finished; }
  });
}
