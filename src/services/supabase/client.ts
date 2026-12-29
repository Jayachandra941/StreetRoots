import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { backend } from '@/config/env';
import type { Database } from '@/types/database';
import { preparePKCE } from './crypto';
import { sessionStorage } from './storage';

let client: SupabaseClient<Database> | undefined;
export function getClient() {
  if (backend.mode !== 'live') throw new Error('Account services unavailable');
  if (!client) {
    preparePKCE();
    client = createClient<Database>(backend.url, backend.key, {
      auth: {
        flowType: 'pkce',
        detectSessionInUrl: false,
        persistSession: true,
        autoRefreshToken: true,
        storage: sessionStorage,
      },
    });
  }
  return client;
}
