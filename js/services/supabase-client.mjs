import { isProductionOrigin, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './site-config.mjs';

// Load the browser SDK only on the production website. The loader is injectable
// so tests can verify the project configuration without network requests.
const loadSdk = () => import('https://esm.sh/@supabase/supabase-js@2');

export async function loadSiteClient(origin = location.origin, importSdk = loadSdk) {
  if (!isProductionOrigin(origin)) {
    throw new Error('Authentication is disabled outside the production site.');
  }
  const { createClient } = await importSdk();
  return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
}

// A separate, non-persistent client prevents an invitation from changing the
// password of an account already signed in on this browser.
export async function loadInvitationClient(origin = location.origin, importSdk = loadSdk) {
  if (!isProductionOrigin(origin)) {
    throw new Error('Authentication is disabled outside the production site.');
  }
  const { createClient } = await importSdk();
  return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      storageKey: 'examteq-invitation-session',
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
