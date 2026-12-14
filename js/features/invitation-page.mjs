import { readInvitationToken, createInvitationService } from '../services/invitation.mjs';
import { loadInvitationClient } from '../services/supabase-client.mjs';
import { setupInvitationPage } from './invitation-ui.mjs';

const token = readInvitationToken(location.hash);
// The token is never sent to the static web server or retained in the address bar.
if (location.hash || location.search) history.replaceState(null, '', location.pathname);
const status = document.getElementById('invitationStatus');
try {
  if (!token) {
    status.textContent = 'Open the private invitation link sent by ExamTeq. If you need a new invitation, contact info@examteq.com.';
  } else {
    const client = await loadInvitationClient();
    setupInvitationPage(document, createInvitationService(client.auth, token));
  }
} catch {
  status.textContent = 'Account activation is unavailable. Reopen your invitation link or contact info@examteq.com.';
}
