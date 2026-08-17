import Link from "next/link";
import { APP_NAME } from "@/lib/constants";
import { getSessionContext, isAuthority } from "@/lib/auth";
import { signOutAction } from "@/app/(auth)/actions";
import { NivaraMark } from "@/components/nivara-mark";
import { NavLink } from "@/components/nav-link";

type SiteHeaderProps = {
  /** Dark variant sits on the hero; light variant sits on interior pages. */
  variant?: "dark" | "light";
};

/**
 * Sticky on every page, not just the ones that scroll far — a floating,
 * blurred bar is the one piece of "premium SaaS" chrome cheap enough to add
 * everywhere. The dark variant carries its own translucent background now
 * (rather than relying on a parent wrapper only as tall as the header), so
 * it keeps reading correctly once it's pinned above scrolled content.
 */
export async function SiteHeader({ variant = "light" }: SiteHeaderProps) {
  const dark = variant === "dark";
  const session = await getSessionContext();

  const linkClass = dark
    ? "text-slate-300 hover:bg-white/10 hover:text-white"
    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900";

  return (
    <header
      className={`sticky top-0 z-40 ${
        dark
          ? "border-b border-white/10 bg-slate-950/80 backdrop-blur"
          : "border-b border-slate-200 bg-white/80 backdrop-blur"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-5">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <NivaraMark />
          <span
            className={`text-lg font-semibold tracking-tight ${
              dark ? "text-white" : "text-slate-900"
            }`}
          >
            {APP_NAME}
          </span>
        </Link>

        <nav className="flex items-center gap-1 sm:gap-2">
          {session && isAuthority(session.profile.role) && (
            <NavLink
              href="/dashboard"
              className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${linkClass}`}
            >
              Dashboard
            </NavLink>
          )}

          {session ? (
            <>
              <NavLink
                href="/reports"
                className={`hidden rounded-lg px-3 py-2 text-sm font-medium transition-colors sm:inline-flex ${linkClass}`}
              >
                My reports
              </NavLink>
              <Link
                href="/report"
                className="rounded-lg bg-brand-700 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800"
              >
                Report a drain
              </Link>
              <form action={signOutAction}>
                <button
                  type="submit"
                  className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${linkClass}`}
                >
                  Sign out
                </button>
              </form>
            </>
          ) : (
            <>
              <NavLink
                href="/login"
                className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${linkClass}`}
              >
                Sign in
              </NavLink>
              <Link
                href="/report"
                className="rounded-lg bg-brand-700 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800"
              >
                Report a drain
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
