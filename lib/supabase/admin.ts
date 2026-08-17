import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { assertServerOnly, publicSupabaseEnv, serviceRoleKey } from "@/lib/env";
import type { Database } from "./database.types";

/**
 * Service-role Supabase client. **Bypasses Row Level Security completely.**
 *
 * Only for trusted server-side work that the user is not permitted to do
 * directly: writing ai_observations, creating and merging incidents, storing
 * risk_score_factors and appending to audit_log.
 *
 * Rules for every caller:
 *  1. Establish the acting user with getCurrentUser() first.
 *  2. Check their role yourself — RLS is not doing it for you here.
 *  3. Never pass a user-supplied id straight into a query.
 *  4. Never import this file from a client component.
 */
export function createAdminClient() {
  assertServerOnly("lib/supabase/admin");

  const { url } = publicSupabaseEnv();

  return createSupabaseClient<Database>(url, serviceRoleKey(), {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
