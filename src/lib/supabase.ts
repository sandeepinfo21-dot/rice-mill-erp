import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn('Supabase env vars missing: check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY');
}

export const supabase = createClient(
  supabaseUrl || 'https://jmygtepekvioplgectfb.supabase.co',
  supabaseAnonKey || 'sb_publishable_LgSEAp8g6sFpbey7u_TLAQ_t8APo3aM',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  }
);

export const DEMO_PRESENTER_EMAIL = 'ricemill.presenter@gmail.com';
export const DEMO_PRESENTER_PASS = 'Demo@Mill2026';
