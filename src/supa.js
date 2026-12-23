// Supabase client. The URL and "anon" key are public by design: they only let
// a browser talk to the database, and row level security decides what each
// logged-in user may touch. They come from build-time settings (the
// host's environment variables or a local .env file), never hard-coded here.
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const configured = Boolean(url && key);
export const publicConfig = { server: url, appKey: key };

export const supabase = configured
  ? createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
    })
  : null;
