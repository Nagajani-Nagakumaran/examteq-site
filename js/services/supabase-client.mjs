import { isProductionOrigin, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './site-config.mjs';

// Load the browser SDK only on the production website. The loader is injectable
// so tests can verify the project configuration without network requests.
const loadSdk = () => import('https://esm.sh/@supabase/supabase-js@2');

export async function loadAuthClient(origin = location.origin, importSdk = loadSdk) {
  if (!isProductionOrigin(origin)) {
    throw new Error('Authentication is disabled outside the production site.');
  }
  const { createClient } = await importSdk();
  return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY).auth;
}
