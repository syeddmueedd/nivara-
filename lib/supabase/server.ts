import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { assertServerOnly, publicSupabaseEnv } from "@/lib/env";
import type { Database } from "./database.types";

/**
 * Supabase client for server components, route handlers and server actions.
 *
 * Still uses the publishable key, so every query is filtered by Row Level
 * Security against the signed-in user. Use this for anything acting *as* the
 * user. For privileged writes (AI observations, incidents, risk factors, audit
 * entries) use createAdminClient() from ./admin instead.
 */
export async function createClient() {
  assertServerOnly("lib/supabase/server");

  const { url, key } = publicSupabaseEnv();
  const cookieStore = await cookies();

  return createServerClient<Database>(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot set cookies. Session refresh is handled by
          // the middleware, so this is safe to swallow.
        }
      },
    },
  });
}

/** The signed-in user, or null. Never trust a user id from the client. */
export async function getCurrentUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

/** The signed-in user's profile row (includes their role), or null. */
export async function getCurrentProfile() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  return data ?? null;
}
