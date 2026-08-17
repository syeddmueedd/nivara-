/**
 * Environment access for NIVARA.
 *
 * Rules enforced here:
 *  - Values are read lazily, never at module load, so a missing variable
 *    produces a clear error at the point of use instead of breaking the build.
 *  - Only NEXT_PUBLIC_* values are exported from this module. Anything secret
 *    (the service-role key, the AI key) is read inside server-only modules.
 *  - process.env.NEXT_PUBLIC_* is written out in full so Next.js can inline it
 *    at build time. Do not refactor these into dynamic lookups.
 */

function required(name: string, value: string | undefined): string {
  if (!value || value.trim() === "") {
    throw new Error(
      `Missing environment variable ${name}. Copy .env.example to .env.local and fill it in.`,
    );
  }
  return value;
}

/** Supabase connection details that are safe to ship to the browser. */
export function publicSupabaseEnv(): { url: string; key: string } {
  return {
    url: required(
      "NEXT_PUBLIC_SUPABASE_URL",
      process.env.NEXT_PUBLIC_SUPABASE_URL,
    ),
    key: required(
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    ),
  };
}

/*
 * The map needs no environment variable at all. Phase 9 uses Leaflet with
 * OpenStreetMap's standard tiles: no token, no account, no billing.
 */

/** Throws if called anywhere a browser bundle could reach. */
export function assertServerOnly(moduleName: string): void {
  if (typeof window !== "undefined") {
    throw new Error(
      `${moduleName} is server-only and must never be imported into a client component.`,
    );
  }
}

/** Server-only. Bypasses Row Level Security — handle with care. */
export function serviceRoleKey(): string {
  assertServerOnly("serviceRoleKey()");
  return required(
    "SUPABASE_SERVICE_ROLE_KEY",
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
}
