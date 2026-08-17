"use client";

import { createBrowserClient } from "@supabase/ssr";
import { publicSupabaseEnv } from "@/lib/env";
import type { Database } from "./database.types";

type BrowserClient = ReturnType<typeof createBrowserClient<Database>>;

let cached: BrowserClient | undefined;

/**
 * Supabase client for client components.
 *
 * Uses the publishable key and is bound by Row Level Security, so it can only
 * ever see what the signed-in user is allowed to see. Memoised because
 * createBrowserClient opens its own auth listener.
 */
export function createClient(): BrowserClient {
  if (!cached) {
    const { url, key } = publicSupabaseEnv();
    cached = createBrowserClient<Database>(url, key);
  }
  return cached;
}
