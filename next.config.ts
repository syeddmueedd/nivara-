import type { NextConfig } from "next";

/**
 * Security headers, applied to every route.
 *
 * Scoped deliberately, not maximally strict: this app still needs Next.js's
 * own inline hydration scripts (no nonce wiring in this phase — that is a
 * further hardening step, not a Phase 12 requirement) and a handful of
 * `style={{ … }}` attributes (the risk-breakdown bars, the map popups, the
 * dashboard risk-distribution bar). `script-src`/`style-src` therefore keep
 * `'unsafe-inline'`; everything else — origins, framing, base tag, form
 * targets — is locked down.
 *
 * `img-src`/`connect-src` allow any `*.supabase.co` subdomain rather than one
 * hardcoded project ref, so this config works unmodified against any Supabase
 * project this app is pointed at (see lib/env.ts for the same philosophy).
 * `img-src` also allows `blob:` — report photo previews are local object URLs
 * before upload — and OpenStreetMap's tile subdomains for the Leaflet map.
 */
// React's development mode calls eval() for its component-stack / hot-reload
// machinery (never in production). Without this, the CSP blocks it outright
// and the dev console fills with "eval() is not supported" errors. Kept
// strictly dev-only so the production CSP stays as tight as documented above.
const SCRIPT_SRC =
  process.env.NODE_ENV === "production"
    ? "script-src 'self' 'unsafe-inline'"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval'";

const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    // geolocation stays available to this origin — the report form's "Use my
    // current location" button depends on it. Nothing else is needed.
    value: "camera=(), microphone=(), geolocation=(self), interest-cohort=()",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains",
  },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      SCRIPT_SRC,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://*.supabase.co https://*.tile.openstreetmap.org",
      "font-src 'self'",
      "connect-src 'self' https://*.supabase.co",
      "frame-src 'none'",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      // Deliberately no `upgrade-insecure-requests`: it forces the browser to
      // upgrade *every* same-origin request — including Next.js's own Link
      // prefetches — to https, which breaks `npm run dev`/`npm start` on
      // plain http://localhost with ERR_SSL_PROTOCOL_ERROR. The
      // Strict-Transport-Security header above already forces https for the
      // real deployment; this directive would only additionally break the
      // beginner-developer local workflow this project is built around.
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: SECURITY_HEADERS,
      },
    ];
  },
};

export default nextConfig;
