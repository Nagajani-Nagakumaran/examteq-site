import { isProductionOrigin } from '../services/site-config.mjs';
import { loadSiteClient } from '../services/supabase-client.mjs';
import { createMembershipLookup } from '../services/membership.mjs';
import { createResourceService } from '../services/resources.mjs';
import { setupResourceLibrary } from './resources-ui.mjs';
import { createAuthService } from '../services/auth.mjs';
import { setupAccountPage, setupMemberPage } from './auth-ui.mjs';

const page = document.querySelector('[data-auth-page]').dataset.authPage;
const navigate = path => location.assign(path);
try {
  const client = await loadSiteClient();
  const service = createAuthService(client.auth, createMembershipLookup(client));
  if (page === 'members') {
    const resources = setupResourceLibrary(document, createResourceService(client, service.currentMember));
    setupMemberPage(document, service, navigate, undefined, resources);
  }
  else setupAccountPage(document, service, navigate, page);
} catch {
  const message = isProductionOrigin(location.origin)
    ? 'Authentication is unavailable. Please refresh or try again later.'
    : 'Authentication is disabled in local and preview environments to protect production accounts.';
  const status = document.getElementById(page === 'members' ? 'gateMessage' : 'authStatus');
  status.textContent = message;
  if (page === 'members') document.getElementById('gateTitle').textContent = 'Authentication unavailable';
}
