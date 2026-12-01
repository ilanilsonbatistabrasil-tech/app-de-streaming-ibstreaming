import 'server-only'

import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { supabaseUrl } from './config'

export function createAdminClient() {
  // Prefer the explicitly configured IBSTREAMING Supabase secret key.
  // Keep the integration and legacy service-role variables as fallbacks.
  const adminKey =
    process.env.IBSTREAMING_SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!adminKey) {
    throw new Error(
      'IBSTREAMING_SUPABASE_SECRET_KEY (ou SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY) não está configurada no servidor.',
    )
  }

  return createSupabaseClient(supabaseUrl, adminKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  })
}
