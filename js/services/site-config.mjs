// Public browser configuration only. Never place a secret or service-role key here.
export const SITE_ORIGIN = 'https://examteq.com';
export const SUPABASE_URL = 'https://iieibaeihyeowbdtlcyo.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_uWEOO9vCKA-NHuyLXyPXTQ_b_UHMfXv';

// A development safeguard, not a substitute for server-side authorisation.
export function isProductionOrigin(origin) {
  return origin === SITE_ORIGIN || origin === 'https://www.examteq.com';
}
