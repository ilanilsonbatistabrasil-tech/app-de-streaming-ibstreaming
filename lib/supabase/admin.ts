import 'server-only'

import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { supabaseUrl } from './config'

export function createAdminClient() {
  // Prefer the current Supabase secret key provided by the Vercel integration.
  // Keep the legacy service-role variable as a backwards-compatible fallback.
  const adminKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!adminKey) {
    throw new Error('SUPABASE_SECRET_KEY (ou SUPABASE_SERVICE_ROLE_KEY) não está configurada no servidor.')
  }

  return createSupabaseClient(supabaseUrl, adminKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  })
}
