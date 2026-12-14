// The anonymous key is public client configuration, never a service-role secret.
// Keep development and preview deployments disconnected from production Auth.
const SUPABASE_URL = "https://kblzukxjorgdebwrwgzb.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtibHp1a3hqb3JnZGVid3J3Z3piIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTg0NDk0NzEsImV4cCI6MjA3NDAyNTQ3MX0.wZGDtJCIzSEJREkqeIkoAvCN81XeMFOmEJ3LrJaaLi8";
const productionOrigins = new Set(['https://examteq.com', 'https://www.examteq.com']);

export async function loadAuthClient(origin = location.origin) {
  if (!productionOrigins.has(origin)) {
    throw new Error('Authentication is disabled outside the production site.');
  }
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY).auth;
}
