import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readInvitationToken, createInvitationService } from '../js/services/invitation.mjs';
import { loadInvitationClient } from '../js/services/supabase-client.mjs';
import { setupInvitationPage } from '../js/features/invitation-ui.mjs';
const token = 'a'.repeat(64);
const user = { id: 'invited', email_confirmed_at: '2026-12-14' };
const success = data => ({ data, error: null });
const failure = { data: null, error: { message: 'private provider error' } };
const fixture = () => {
  const calls = [];
  const auth = {
    async verifyOtp(input) { calls.push(['verify', input]); return success({ user, session: { user } }); },
    async getUser() { calls.push(['user']); return success({ user }); },
    async updateUser(input) { calls.push(['password', input]); return success({ user }); },
    async signOut(input) { calls.push(['logout', input]); return success(null); },
  };
  return { auth, calls };
};
test('invitation tokens must be present, well-formed and unique in the fragment', () => {
  assert.equal(readInvitationToken(`#token_hash=${token}`), token);
  for (const hash of ['', '#access_token=abc', '#token_hash=short', `#token_hash=${token}&token_hash=${token}`, '#token_hash=%3Cscript%3E']) assert.equal(readInvitationToken(hash), null);
});
test('activation client is isolated from normal sessions and unavailable outside production', async () => {
  await assert.rejects(loadInvitationClient('http://127.0.0.1:8001', () => assert.fail('no SDK')), /disabled outside/);
  const client = {};
  assert.equal(await loadInvitationClient('https://examteq.com', async () => ({ createClient(url, key, options) {
    assert.match(url, /^https:\/\/.*\.supabase\.co$/); assert.match(key, /^sb_publishable_/);
    assert.deepEqual(options.auth, { storageKey: 'examteq-invitation-session', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false });
    return client;
  } })), client);
});
test('activation verifies an invite before setting a password and ends only its own session', async () => {
  const { auth, calls } = fixture(); const service = createInvitationService(auth, token);
  assert.deepEqual(calls, []);
  assert.equal(await service.activate('short'), 'invalid-password'); assert.deepEqual(calls, []);
  assert.equal(await service.activate('new password'), 'activated');
  assert.deepEqual(calls, [['verify', { token_hash: token, type: 'invite' }], ['user'], ['password', { password: 'new password' }], ['logout', { scope: 'local' }]]);
  assert.equal(await service.activate('new password'), 'unavailable'); assert.equal(calls.length, 4);
});
test('missing or rejected invitations cannot use an existing account session to change its password', async () => {
  const { auth, calls } = fixture();
  assert.equal(await createInvitationService(auth, null).activate('new password'), 'invalid-link');
  assert.deepEqual(calls, []);
  auth.verifyOtp = async () => failure;
  const service = createInvitationService(auth, token);
  assert.equal(await service.activate('new password'), 'invalid-link');
  assert.equal(await service.activate('new password'), 'invalid-link');
  assert.deepEqual(calls, []);
});
test('activation refuses a mismatched or unconfirmed session', async () => {
  const { auth, calls } = fixture();
  auth.getUser = async () => success({ user: { ...user, id: 'other' } });
  assert.equal(await createInvitationService(auth, token).activate('new password'), 'session-unavailable');
  assert.equal(calls.some(([name]) => name === 'password'), false);
  auth.verifyOtp = async () => success({ user, session: { user: { ...user, id: 'other' } } });
  assert.equal(await createInvitationService(auth, token).activate('new password'), 'invalid-link');
  assert.equal(calls.some(([name]) => name === 'password'), false);
});
test('password failure permits retry without reusing a consumed invitation', async () => {
  const { auth, calls } = fixture();
  const update = auth.updateUser; auth.updateUser = async () => failure;
  const service = createInvitationService(auth, token);
  assert.equal(await service.activate('new password'), 'password-failed');
  auth.updateUser = update;
  assert.equal(await service.activate('new password'), 'activated');
  assert.equal(calls.filter(([name]) => name === 'verify').length, 1);
});
test('activation prevents overlapping requests', async () => {
  const { auth } = fixture(); let release;
  auth.verifyOtp = () => new Promise(resolve => { release = resolve; });
  const service = createInvitationService(auth, token);
  const pending = service.activate('new password');
  assert.equal(await service.activate('new password'), 'unavailable');
  release(success({ user, session: { user } }));
  assert.equal(await pending, 'activated');
});
test('activation UI validates matching passwords, clears secrets and confirms approval is separate', async () => {
  const nodes = new Map();
  const get = id => { if (!nodes.has(id)) nodes.set(id, { value: '', textContent: '', hidden: true, disabled: true, reportValidity: () => true, addEventListener(type, fn) { this[type] = fn; } }); return nodes.get(id); };
  let calls = 0;
  setupInvitationPage({ getElementById: get }, { async activate() { calls++; return 'activated'; } });
  const submit = () => get('invitationForm').submit({ preventDefault() {} });
  get('newPassword').value = 'new password'; get('confirmPassword').value = 'wrong password';
  await submit(); assert.equal(calls, 0); assert.match(get('invitationError').textContent, /matching/);
  get('confirmPassword').value = 'new password'; await submit();
  assert.equal(calls, 1); assert.equal(get('newPassword').value, ''); assert.equal(get('confirmPassword').value, '');
  assert.equal(get('invitationForm').hidden, true); assert.match(get('invitationStatus').textContent, /subject to ExamTeq approval/);
});
test('invitation template uses a private fragment and the page initially hides the activation form', () => {
  const html = readFileSync(new URL('../activate.html', import.meta.url), 'utf8');
  const template = readFileSync(new URL('../supabase/templates/invite.html', import.meta.url), 'utf8');
  assert.match(template, /\{\{ \.SiteURL \}\}\/activate\.html#token_hash=\{\{ \.TokenHash \}\}/);
  assert.doesNotMatch(template, /ConfirmationURL|\?token_hash/);
  assert.match(html, /id="invitationForm"[^>]*\bhidden\b/);
  assert.match(html, /name="referrer" content="no-referrer"/);
});
