import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuthService } from '../js/services/auth.mjs';
import { loadSiteClient } from '../js/services/supabase-client.mjs';
import { setupAccountPage, setupMemberPage } from '../js/features/auth-ui.mjs';

const verified = { id: 'approved-user', email: 'test@example.invalid', email_confirmed_at: '2026-01-01' };
const pending = { email: verified.email, email_confirmed_at: null };
const success = data => ({ data, error: null });
const failure = (code, name) => ({ data: null, error: { code, name, message: 'internal provider details' } });
const tick = () => new Promise(resolve => setImmediate(resolve));
function dom() {
  const nodes = new Map();
  const element = () => ({ value: '', hidden: false, disabled: false, textContent: '', handlers: {},
    reportValidity: () => true, focus() { this.focused = true; },
    addEventListener(type, fn) { this.handlers[type] = fn; },
    set innerHTML(_) { throw Error('Unsafe HTML write'); },
  });
  const get = id => { if (!nodes.has(id)) nodes.set(id, element()); return nodes.get(id); };
  return { get, document: { getElementById: get, querySelectorAll: () => [get('logout1'), get('logout2')] } };
}
const event = { preventDefault() {} };

test('local and preview origins cannot initialise production Supabase Auth', async () => {
  for (const origin of ['http://localhost:8000', 'http://127.0.0.1:8000', 'https://preview.example.invalid', 'https://examteq.com.example.invalid', 'http://examteq.com', 'null']) {
    await assert.rejects(loadSiteClient(origin, () => assert.fail('SDK must not load')), /disabled outside/);
  }
});

test('both production origins initialise Auth with the replacement project and public key', async () => {
  const auth = {};
  const client = { auth };
  let calls = 0;
  const sdk = async () => ({ createClient(url, key) {
    calls++;
    assert.equal(url, 'https://iieibaeihyeowbdtlcyo.supabase.co');
    assert.equal(key, 'sb_publishable_uWEOO9vCKA-NHuyLXyPXTQ_b_UHMfXv');
    return client;
  } });
  for (const origin of ['https://examteq.com', 'https://www.examteq.com']) {
    assert.equal(await loadSiteClient(origin, sdk), client);
  }
  assert.equal(calls, 2);
});

test('SDK loading failures propagate to the account-page availability handler', async () => {
  await assert.rejects(loadSiteClient('https://examteq.com', async () => {
    throw new Error('SDK unavailable');
  }), /SDK unavailable/);
});

test('login distinguishes verified, unverified and failed accounts without leaking provider errors', async () => {
  let result = success({ user: verified });
  const service = createAuthService({ signInWithPassword: async credentials => {
    assert.deepEqual(credentials, { email: verified.email, password: 'test password' }); return result;
  } });
  const login = () => service.login(` ${verified.email} `, 'test password');
  assert.equal(await login(), 'verified');
  result = success({ user: pending }); assert.equal(await login(), 'unverified');
  result = failure('email_not_confirmed'); assert.equal(await login(), 'unverified');
  result = failure('invalid_credentials'); assert.equal(await login(), 'error');
});

test('registration, resend and recovery retain the production callback URLs', async () => {
  let registration = success({ user: pending, session: null });
  const service = createAuthService({
    signUp: async input => { assert.equal(input.options.emailRedirectTo, 'https://examteq.com/members.html'); return registration; },
    resend: async input => { assert.deepEqual(input, { type: 'signup', email: verified.email, options: { emailRedirectTo: 'https://examteq.com/members.html' } }); return success(); },
    resetPasswordForEmail: async (email, options) => { assert.equal(email, verified.email); assert.deepEqual(options, { redirectTo: 'https://examteq.com/login.html' }); return success(); },
  });
  assert.equal(await service.register(verified.email, 'test password'), 'pending');
  registration = success({ user: verified, session: {} });
  assert.equal(await service.register(verified.email, 'test password'), 'verified');
  registration = failure('weak_password'); assert.equal(await service.register(verified.email, 'test password'), 'error');
  assert.equal(await service.resend(verified.email), true);
  assert.equal(await service.requestRecovery(verified.email), true);
});

test('server user lookup fails closed and distinguishes missing sessions from network errors', async () => {
  let result = success({ user: verified });
  const service = createAuthService({ getUser: async () => result });
  assert.deepEqual(await service.currentUser(), { status: 'verified', email: verified.email, id: verified.id });
  result = success({ user: pending }); assert.equal((await service.currentUser()).status, 'unverified');
  result = failure(undefined, 'AuthSessionMissingError'); assert.equal((await service.currentUser()).status, 'signed-out');
  result = failure('network'); assert.deepEqual(await service.currentUser(), { status: 'error' });
  const broken = createAuthService({ getUser: async () => { throw Error('network'); } });
  assert.deepEqual(await broken.currentUser(), { status: 'error' });
});

test('password updates and logout report provider failures without throwing', async () => {
  const service = createAuthService({
    updateUser: async input => { assert.deepEqual(input, { password: 'new password' }); return success(); },
    signOut: async () => failure('network'),
    resetPasswordForEmail: async () => { throw Error('network'); },
  });
  assert.equal(await service.updatePassword('new password'), true);
  assert.equal(await service.logout(), false);
  assert.equal(await service.requestRecovery(verified.email), false);
});

test('login blocks overlapping requests and routes only verified results', async () => {
  const { get, document } = dom();
  let finish, calls = 0; const routes = [];
  setupAccountPage(document, { login: () => { calls++; return new Promise(resolve => { finish = resolve; }); }, subscribe() {} }, p => routes.push(p), 'login');
  const submit = get('authForm').handlers.submit;
  const first = submit(event); assert.equal(get('authSubmit').disabled, true);
  await submit(event); assert.equal(calls, 1);
  finish('unverified'); await first; assert.equal(routes.length, 0); assert.match(get('error').textContent, /verify/);
  const second = submit(event); finish('verified'); await second; assert.deepEqual(routes, ['/members.html']);
});

test('recovery requires a recovery event and matching passwords before updating', async () => {
  const { get, document } = dom(); const routes = []; let callback, calls = 0;
  setupAccountPage(document, { subscribe: fn => { callback = fn; }, updatePassword: async password => { assert.equal(password, 'new password'); calls++; return true; } }, p => routes.push(p), 'login');
  const submit = get('recoveryForm').handlers.submit;
  get('newPassword').value = 'new password'; get('confirmPassword').value = 'mismatch';
  await submit(event); assert.equal(calls, 0);
  callback('PASSWORD_RECOVERY', null); await submit(event); assert.equal(calls, 0);
  callback('PASSWORD_RECOVERY', {}); assert.equal(get('authForm').hidden, true); assert.equal(get('recoveryForm').hidden, false);
  await submit(event); assert.match(get('recoveryError').textContent, /matching/); assert.equal(calls, 0);
  get('confirmPassword').value = 'new password'; await submit(event);
  assert.equal(calls, 1); assert.deepEqual(routes, ['/members.html']); assert.equal(get('newPassword').value, '');
});

test('registration prevents duplicate successful signup and email actions validate input', async () => {
  const { get, document } = dom(); let calls = 0;
  setupAccountPage(document, { register: async () => { calls++; return 'pending'; } }, () => {}, 'signup');
  await get('authForm').handlers.submit(event); await get('authForm').handlers.submit(event);
  assert.equal(calls, 1); assert.equal(get('authSubmit').disabled, true); assert.match(get('ok').textContent, /verification/);
  const login = dom(); let sent = 0;
  setupAccountPage(login.document, { subscribe() {}, requestRecovery: async () => { sent++; return true; } }, () => {}, 'login');
  login.get('resetPassword').handlers.click(); assert.equal(sent, 0);
  login.get('email').reportValidity = () => false;
  await login.get('authForm').handlers.submit(event); assert.equal(sent, 0);
  login.get('email').reportValidity = () => true;
  await login.get('authForm').handlers.submit(event); assert.equal(sent, 1); assert.match(login.get('ok').textContent, /If an account exists/);
});

test('forgot password shows only the email and returning restores login without retaining the password', async () => {
  const { get, document } = dom(); let loginCalls = 0, recoveryCalls = 0;
  setupAccountPage(document, {
    subscribe() {}, login: async () => { loginCalls++; return 'error'; },
    requestRecovery: async email => { assert.equal(email, verified.email); recoveryCalls++; return true; },
  }, () => {}, 'login');
  get('email').value = verified.email; get('password').value = 'old password';
  get('resetPassword').handlers.click();
  assert.equal(recoveryCalls, 0); assert.equal(get('password').value, '');
  assert.equal(get('password').hidden, true); assert.equal(get('password').disabled, true);
  assert.equal(get('password').required, false); assert.equal(get('passwordLabel').hidden, true);
  assert.equal(get('resendVerification').hidden, true); assert.equal(get('signupPrompt').hidden, true);
  assert.equal(get('authSubmit').textContent, 'Send reset link');
  assert.equal(get('resetPassword').textContent, 'Back to login');
  assert.equal(get('email').focused, true);
  await get('authForm').handlers.submit(event);
  assert.equal(recoveryCalls, 1); assert.equal(loginCalls, 0);
  get('resetPassword').handlers.click();
  assert.equal(get('password').hidden, false); assert.equal(get('password').disabled, false);
  assert.equal(get('password').required, true); assert.equal(get('passwordLabel').hidden, false);
  assert.equal(get('resendVerification').hidden, true); assert.equal(get('signupPrompt').hidden, false);
  assert.equal(get('email').value, verified.email); assert.equal(get('ok').textContent, '');
  assert.equal(get('authSubmit').textContent, 'Login'); assert.equal(get('password').focused, true);
  await get('authForm').handlers.submit(event); assert.equal(loginCalls, 1);
});

test('reset request blocks duplicate submissions and mode switching while pending; failure allows retry', async () => {
  const { get, document } = dom(); let finish, calls = 0;
  setupAccountPage(document, { subscribe() {}, requestRecovery: () => {
    calls++; return new Promise(resolve => { finish = resolve; });
  } }, () => {}, 'login');
  assert.equal(get('email').value, '');
  get('resetPassword').handlers.click();
  assert.equal(get('authSubmit').textContent, 'Send reset link');
  assert.equal(get('password').hidden, true);
  assert.equal(calls, 0);
  const first = get('authForm').handlers.submit(event);
  assert.equal(get('authSubmit').disabled, true); assert.equal(get('resetPassword').disabled, true);
  get('resetPassword').handlers.click(); await get('authForm').handlers.submit(event);
  assert.equal(calls, 1); assert.equal(get('password').hidden, true);
  finish(false); await first;
  assert.match(get('error').textContent, /Unable to process/);
  assert.equal(get('authSubmit').disabled, false);
  const retry = get('authForm').handlers.submit(event); finish(true); await retry;
  assert.equal(calls, 2); assert.equal(get('error').textContent, '');
  assert.match(get('ok').textContent, /If an account exists/);
});

test('verification resend is hidden initially and only available for the submitted unverified email', async () => {
  const { get, document } = dom(); let result = 'unverified'; const sent = [];
  setupAccountPage(document, { subscribe() {}, login: async () => result,
    resend: async email => { sent.push(email); return true; } }, () => {}, 'login');
  const resend = get('resendVerification'), submit = get('authForm').handlers.submit;
  assert.equal(resend.hidden, true); assert.equal(resend.disabled, true);
  get('email').value = verified.email;
  await resend.handlers.click(); assert.deepEqual(sent, []);
  await submit(event); assert.equal(resend.hidden, false); assert.equal(resend.disabled, false);
  await resend.handlers.click(); assert.deepEqual(sent, [verified.email]);
  get('email').value = 'another@example.invalid'; get('email').handlers.input();
  assert.equal(resend.hidden, true); assert.equal(resend.disabled, true);
  await resend.handlers.click(); assert.deepEqual(sent, [verified.email]);
  await submit(event); assert.equal(resend.hidden, false);
  get('resetPassword').handlers.click(); assert.equal(resend.hidden, true);
  get('resetPassword').handlers.click(); assert.equal(resend.hidden, true);
  result = 'error'; await submit(event); assert.equal(resend.hidden, true);
});

test('an unverified response cannot reveal resend for an email edited during login', async () => {
  const { get, document } = dom(); let finish;
  setupAccountPage(document, { subscribe() {}, login: () => new Promise(resolve => { finish = resolve; }) }, () => {}, 'login');
  get('email').value = verified.email;
  const request = get('authForm').handlers.submit(event);
  get('email').value = 'another@example.invalid'; get('email').handlers.input();
  finish('unverified'); await request;
  assert.equal(get('resendVerification').hidden, true);
  assert.equal(get('resendVerification').disabled, true);
});

test('dashboard renders user email only as text and hides content on verification failure', async () => {
  const { get, document } = dom(); const routes = []; let callback;
  const email = '<img src=x onerror=alert(1)>@example.invalid';
  let result = { status: 'unverified', email };
  setupMemberPage(document, { subscribe: fn => { callback = fn; }, currentMember: async () => result }, p => routes.push(p), fn => fn());
  await tick(); assert.equal(get('content').hidden, true); assert.ok(get('gateMessage').textContent.includes(email));
  result = { status: 'verified', email }; callback('SIGNED_IN'); await tick();
  assert.equal(get('userEmail').textContent, email); assert.equal(get('content').hidden, false);
  result = { status: 'error' }; callback('TOKEN_REFRESHED'); await tick();
  assert.equal(get('content').hidden, true); assert.equal(get('userEmail').textContent, ''); assert.equal(routes.length, 0);
});

test('late user lookup cannot reveal dashboard after sign-out', async () => {
  const { get, document } = dom(); const routes = []; let callback, finish;
  setupMemberPage(document, { subscribe: fn => { callback = fn; }, currentMember: () => new Promise(resolve => { finish = resolve; }) }, p => routes.push(p), fn => fn());
  callback('SIGNED_OUT'); finish({ status: 'verified', email: verified.email }); await tick();
  assert.equal(get('content').hidden, true); assert.deepEqual(routes, ['/login.html']);
});

test('verified authentication alone does not grant approved membership', async () => {
  let approval = false;
  const service = createAuthService({ getUser: async () => success({ user: verified }) }, async id => {
    assert.equal(id, verified.id); return approval;
  });
  assert.deepEqual(await service.currentMember(), { status: 'not-approved' });
  approval = true;
  assert.deepEqual(await service.currentMember(), { status: 'verified', email: verified.email, id: verified.id });
  approval = false;
  assert.deepEqual(await service.currentMember(), { status: 'not-approved' });
});

test('membership checks fail closed for missing IDs, lookup errors and unverified sessions', async () => {
  let user = pending;
  let calls = 0;
  const auth = { getUser: async () => success({ user }) };
  const service = createAuthService(auth, async () => { calls++; throw Error('database unavailable'); });
  assert.equal((await service.currentMember()).status, 'unverified');
  user = null;
  assert.equal((await service.currentMember()).status, 'signed-out');
  user = { ...verified, id: undefined };
  assert.equal((await service.currentMember()).status, 'error');
  assert.equal(calls, 0);
  user = verified;
  assert.equal((await service.currentMember()).status, 'error');
  assert.equal(calls, 1);
  assert.equal((await createAuthService(auth).currentMember()).status, 'error');
  assert.equal((await createAuthService(auth, async () => ({ approved: true })).currentMember()).status, 'error');
});

test('dashboard denies verified but unapproved accounts and hides access after revocation', async () => {
  const { get, document } = dom(); let callback;
  let result = { status: 'not-approved' };
  setupMemberPage(document, { subscribe: fn => { callback = fn; }, currentMember: async () => result }, () => {}, fn => fn());
  await tick();
  assert.equal(get('content').hidden, true);
  assert.equal(get('gateTitle').textContent, 'Membership approval required');
  assert.equal(get('gateActions').hidden, true);
  result = { status: 'verified', email: verified.email };
  callback('SIGNED_IN'); await tick();
  assert.equal(get('content').hidden, false);
  result = { status: 'not-approved' };
  callback('TOKEN_REFRESHED'); await tick();
  assert.equal(get('content').hidden, true);
  assert.equal(get('userEmail').textContent, '');
});
