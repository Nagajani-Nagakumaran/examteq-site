// An invitation must be verified explicitly. No existing login session can
// authorise password creation: the invitation client keeps its own session.
export function readInvitationToken(fragment) {
  const params = new URLSearchParams(fragment.replace(/^#/, ''));
  const tokens = params.getAll('token_hash');
  return tokens.length === 1 && /^[A-Za-z0-9_-]{32,256}$/.test(tokens[0])
    ? tokens[0] : null;
}

export function createInvitationService(auth, token) {
  let verifiedId = null, busy = false, complete = false;
  return {
    async activate(password) {
      if (busy || complete) return 'unavailable';
      if (typeof password !== 'string' || password.length < 8) return 'invalid-password';
      if (!token && !verifiedId) return 'invalid-link';
      busy = true;
      try {
        if (!verifiedId) {
          const { data, error } = await auth.verifyOtp({ token_hash: token, type: 'invite' });
          if (error || !data?.session || !data?.user?.id || !data.user.email_confirmed_at
            || data.session.user?.id !== data.user.id) {
            token = null;
            return 'invalid-link';
          }
          verifiedId = data.user.id;
          token = null; // The one-time invitation has been consumed.
        }
        const { data: current, error: lookupError } = await auth.getUser();
        if (lookupError || current?.user?.id !== verifiedId || !current.user.email_confirmed_at) {
          return 'session-unavailable';
        }
        const { data, error } = await auth.updateUser({ password });
        if (error || data?.user?.id !== verifiedId) return 'password-failed';
        complete = true;
        // End only the temporary activation session, never other devices.
        try { await auth.signOut({ scope: 'local' }); } catch { /* ephemeral session */ }
        return 'activated';
      } catch {
        if (!verifiedId) { token = null; return 'invalid-link'; }
        return 'password-failed';
      } finally { busy = false; }
    },
  };
}
