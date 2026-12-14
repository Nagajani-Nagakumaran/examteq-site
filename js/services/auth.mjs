import { SITE_ORIGIN } from './site-config.mjs';

const loginUrl = `${SITE_ORIGIN}/login.html`;
const memberUrl = `${SITE_ORIGIN}/members.html`;

export function createAuthService(auth, lookupMembership) {
  // Never render raw provider errors or log credentials/tokens.
  async function call(method, ...args) {
    try {
      const result = await auth[method](...args);
      if (result.error) return { ok: false, code: result.error.code, name: result.error.name };
      return { ok: true, data: result.data };
    } catch {
      return { ok: false };
    }
  }
  async function currentUser() {
    const result = await call('getUser');
    if (!result.ok) {
      return { status: result.name === 'AuthSessionMissingError' || result.code === 'session_not_found' ? 'signed-out' : 'error' };
    }
    const user = result.data?.user;
    if (!user) return { status: 'signed-out' };
    return { status: user.email_confirmed_at ? 'verified' : 'unverified', email: user.email ?? '', id: user.id };
  }
  return {
    async login(email, password) {
      const result = await call('signInWithPassword', { email: email.trim(), password });
      if (!result.ok) return result.code === 'email_not_confirmed' ? 'unverified' : 'error';
      return result.data?.user?.email_confirmed_at ? 'verified' : 'unverified';
    },
    async register(email, password) {
      const result = await call('signUp', { email: email.trim(), password, options: { emailRedirectTo: memberUrl } });
      if (!result.ok) return 'error';
      return result.data?.session && result.data?.user?.email_confirmed_at ? 'verified' : 'pending';
    },
    async resend(email) {
      return (await call('resend', { type: 'signup', email: email.trim(), options: { emailRedirectTo: memberUrl } })).ok;
    },
    async requestRecovery(email) {
      return (await call('resetPasswordForEmail', email.trim(), { redirectTo: loginUrl })).ok;
    },
    async updatePassword(password) {
      return (await call('updateUser', { password })).ok;
    },
    currentUser,
    async currentMember() {
      const user = await currentUser();
      if (user.status !== 'verified') return user;
      if (!user.id || typeof lookupMembership !== 'function') return { status: 'error' };
      try {
        const approved = await lookupMembership(user.id);
        if (approved === true) return user;
        if (approved === false) return { status: 'not-approved' };
        return { status: 'error' };
      } catch { return { status: 'error' }; }
    },
    async logout() { return (await call('signOut')).ok; },
    subscribe(callback) { return auth.onAuthStateChange(callback); },
  };
}
