/**
 * Sanitise a `next=` redirect target.
 *
 * Only same-origin absolute paths are allowed. Anything else — a full URL, a
 * protocol-relative `//evil.com`, a backslash trick — falls back to the default.
 * Without this, `/login?next=https://evil.com` is an open redirect and a
 * ready-made phishing link.
 */
export function safeNext(value: string | null | undefined, fallback = "/reports"): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return fallback;
  if (trimmed.includes("\\")) return fallback;
  return trimmed;
}
