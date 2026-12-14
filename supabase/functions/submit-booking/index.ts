import { createBookingHandler } from './handler.mjs';

// Supabase supplies its own server-only API credentials. Never expose these to clients.
let supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
try {
  supabaseKey = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default || supabaseKey;
} catch { /* Fall back to the legacy service-role key if available. */ }
Deno.serve(createBookingHandler({
  turnstileSecret: Deno.env.get('TURNSTILE_SECRET_KEY'),
  resendKey: Deno.env.get('RESEND_BOOKING_API_KEY'),
  supabaseUrl: Deno.env.get('SUPABASE_URL'),
  supabaseKey,
}));
