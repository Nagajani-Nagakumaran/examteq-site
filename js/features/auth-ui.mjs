// UI controllers accept a service so authentication can be tested without live accounts.
export function setupAccountPage(document, service, navigate, mode) {
  const $ = id => document.getElementById(id);
  const form = $('authForm'), submit = $('authSubmit'), email = $('email');
  const error = $('error'), ok = $('ok');
  const reset = $('resetPassword'), resend = $('resendVerification');
  const controls = [submit, reset, resend].filter(Boolean);
  let busy = false, registered = false, recovering = false, requestingReset = false;
  let verificationEmail = null;
  const canResend = () => mode === 'login' && !requestingReset && !recovering
    && verificationEmail !== null && email.value.trim() === verificationEmail;
  const sync = () => {
    controls.forEach(button => { button.disabled = busy || recovering || (registered && button === submit); });
    if (mode === 'login' && resend) {
      resend.hidden = !canResend();
      resend.disabled = busy || !canResend();
    }
  };
  const clear = () => { error.textContent = ''; ok.textContent = ''; };
  function showResetRequest(show, focus = true) {
    requestingReset = show;
    const password = $('password');
    password.value = '';
    password.hidden = show; password.disabled = show; password.required = !show;
    $('passwordLabel').hidden = show;
    verificationEmail = null;
    sync();
    $('signupPrompt').hidden = show;
    $('authTitle').textContent = show ? 'Reset your password' : 'Member Login';
    $('authIntro').textContent = show
      ? 'Enter your email address and we will send you a password reset link.'
      : 'Access your exclusive resources and topic tests.';
    submit.textContent = show ? 'Send reset link' : 'Login';
    reset.textContent = show ? 'Back to login' : 'Forgot password?';
    clear();
    if (focus) (show ? email : password).focus();
  }
  async function run(action) {
    if (busy || recovering) return;
    busy = true; sync(); clear();
    try { await action(); }
    catch { error.textContent = 'Authentication is unavailable. Please try again.'; }
    finally { busy = false; sync(); }
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (busy || recovering || registered) return;
    if (requestingReset) {
      if (!email.reportValidity()) return;
      return run(async () => {
        if (await service.requestRecovery(email.value)) {
          if (!recovering) ok.textContent = 'If an account exists for this email, check your inbox for a reset link.';
        } else if (!recovering) error.textContent = 'Unable to process the request. Please try again later.';
      });
    }
    if (!form.reportValidity()) return;
    const submittedEmail = email.value.trim();
    verificationEmail = null;
    return run(async () => {
      const result = mode === 'signup'
        ? await service.register(submittedEmail, $('password').value)
        : await service.login(submittedEmail, $('password').value);
      if (recovering) return;
      if (result === 'verified') navigate('/members.html');
      else if (result === 'pending') {
        registered = true;
        ok.textContent = 'If registration is available, check your inbox for a verification link.';
      } else if (result === 'unverified') {
        if (mode === 'login' && submittedEmail && email.value.trim() === submittedEmail) {
          verificationEmail = submittedEmail;
          error.textContent = 'Please verify your email before logging in. You can resend the verification email below.';
        } else error.textContent = 'Please verify your email before logging in.';
      }
      else error.textContent = mode === 'signup' ? 'Unable to register. Check your details and try again.' : 'Unable to log in. Check your credentials and try again.';
    });
  });
  function emailAction(button, action, success) {
    button?.addEventListener('click', () => {
      if (busy || recovering || (mode === 'login' && !canResend()) || !email.reportValidity()) return;
      const submittedEmail = email.value.trim();
      return run(async () => {
        const sent = await action(submittedEmail);
        if (recovering || (mode === 'login' && !canResend())) return;
        if (sent) ok.textContent = success;
        else error.textContent = 'Unable to process the request. Please try again later.';
      });
    });
  }
  emailAction(resend, service.resend, 'If verification is required, check your inbox for a confirmation link.');
  if (mode === 'login') {
    email.addEventListener('input', () => {
      if (verificationEmail !== null && email.value.trim() !== verificationEmail) {
        verificationEmail = null; clear(); sync();
      }
    });
    reset.addEventListener('click', () => {
      if (busy || recovering) return;
      showResetRequest(!requestingReset);
    });
    const recoveryForm = $('recoveryForm'), recoverySubmit = $('recoverySubmit');
    const recoveryError = $('recoveryError'), recoveryStatus = $('recoveryStatus');
    let recoveryBusy = false;
    service.subscribe((event, session) => {
      // No awaited Auth calls inside the provider's event callback.
      if (event === 'PASSWORD_RECOVERY' && session) {
        recovering = true; showResetRequest(false, false);
        $('authTitle').textContent = 'Reset your password';
        $('authIntro').textContent = 'Choose a new password for your ExamTeq account.';
        $('signupPrompt').hidden = true;
        form.hidden = true; recoveryForm.hidden = false;
        recoverySubmit.disabled = false; sync();
      } else if (event === 'SIGNED_OUT' && recovering) {
        recovering = false; recoveryForm.hidden = true; form.hidden = false; showResetRequest(false, false); sync();
      }
    });
    recoveryForm.addEventListener('submit', async event => {
      event.preventDefault();
      if (!recovering || recoveryBusy || !recoveryForm.reportValidity()) return;
      recoveryError.textContent = ''; recoveryStatus.textContent = '';
      const password = $('newPassword').value;
      if (password.length < 8 || password !== $('confirmPassword').value) {
        recoveryError.textContent = 'Enter matching passwords of at least eight characters.'; return;
      }
      recoveryBusy = true; recoverySubmit.disabled = true;
      try {
        if (!await service.updatePassword(password)) {
          recoveryError.textContent = 'Unable to update your password. Request a new link if necessary.'; return;
        }
        $('newPassword').value = ''; $('confirmPassword').value = '';
        recoveryStatus.textContent = 'Password updated.';
        // The recovery link creates an authenticated session. Continue to the
        // dashboard, where the user is verified again by the Auth server.
        recovering = false;
        navigate('/members.html');
      } catch { recoveryError.textContent = 'Unable to complete recovery. Please try again.'; }
      finally { recoveryBusy = false; recoverySubmit.disabled = !recovering; }
    });
  }
  $('authStatus').textContent = '';
  sync();
}

export function setupMemberPage(document, service, navigate, defer = fn => setTimeout(fn, 0), resources) {
  const $ = id => document.getElementById(id);
  const gate = $('gate'), content = $('content'), actions = $('gateActions');
  const title = $('gateTitle'), message = $('gateMessage'), status = $('memberStatus');
  const resend = $('resendConfirmation');
  const logoutButtons = [...document.querySelectorAll('[data-logout]')];
  let revision = 0, currentEmail = '', loggingOut = false, sending = false;
  const hide = () => { resources?.clear(); gate.hidden = false; content.hidden = true; actions.hidden = true; $('userEmail').textContent = ''; currentEmail = ''; };
  async function guard(version) {
    const result = await service.currentMember();
    if (version !== revision || loggingOut) return;
    if (result.status === 'signed-out') { navigate('/login.html'); return; }
    if (result.status === 'verified') {
      $('userEmail').textContent = result.email; gate.hidden = true; content.hidden = false; resources?.load(result.id); return;
    }
    if (result.status === 'unverified') {
      currentEmail = result.email;
      title.textContent = 'Email verification required';
      message.textContent = `Please click the confirmation link sent to ${currentEmail}.`;
      actions.hidden = false; resend.disabled = !currentEmail || sending;
    } else if (result.status === 'not-approved') {
      title.textContent = 'Membership approval required';
      message.textContent = 'Your account is verified, but membership access has not been approved. Please contact info@examteq.com if you need help.';
    } else {
      title.textContent = 'Unable to verify your session';
      message.textContent = 'Please refresh the page or log in again.';
    }
  }
  function scheduleGuard() {
    const version = ++revision; hide();
    title.textContent = 'Loading your dashboard…'; message.textContent = 'Checking your session and membership.';
    defer(() => guard(version));
  }
  service.subscribe((event) => {
    if (event === 'SIGNED_OUT') {
      ++revision; hide(); navigate('/login.html');
    } else if (['SIGNED_IN', 'USER_UPDATED', 'TOKEN_REFRESHED'].includes(event) && !loggingOut) scheduleGuard();
  });
  resend.addEventListener('click', async () => {
    if (sending || !currentEmail) return;
    sending = true; resend.disabled = true;
    try { status.textContent = await service.resend(currentEmail) ? 'If verification is required, check your inbox.' : 'Unable to resend confirmation. Try again later.'; }
    finally { sending = false; resend.disabled = !currentEmail; }
  });
  logoutButtons.forEach(button => {
    button.disabled = false;
    button.addEventListener('click', async () => {
      if (loggingOut) return;
      loggingOut = true; ++revision; hide();
      logoutButtons.forEach(control => { control.disabled = true; });
      if (await service.logout()) navigate('/login.html');
      else {
        title.textContent = 'Unable to log out'; message.textContent = 'Please try again.';
        loggingOut = false; logoutButtons.forEach(control => { control.disabled = false; });
      }
    });
  });
  scheduleGuard();
}
