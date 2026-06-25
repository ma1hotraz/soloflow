import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ADMIN_KEY =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

/**
 * Elevated Supabase client. Bypasses RLS and must stay server-only.
 * Use only for privileged operations that cannot run under the user's context,
 * such as deleting the auth user during account deletion.
 */
export function createSupabaseAdminClient() {
  if (!ADMIN_KEY) {
    throw new Error("SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY is not set");
  }
  return createClient(SUPABASE_URL, ADMIN_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
