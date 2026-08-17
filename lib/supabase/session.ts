import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { publicSupabaseEnv } from "@/lib/env";
import type { Database } from "./database.types";

/**
 * Refreshes the Supabase auth session on every request and returns both the
 * response carrying the updated cookies and the resolved user.
 *
 * Called from proxy.ts. Must run on every request that could touch auth,
 * otherwise expired tokens are never rotated and users get logged out
 * unexpectedly.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const { url, key } = publicSupabaseEnv();

  const supabase = createServerClient<Database>(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // getUser() revalidates the token with Supabase. Never trust getSession()
  // here — it reads the cookie without verifying it.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return { response, user };
}
