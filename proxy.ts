import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/session";

/**
 * Request interception for NIVARA.
 *
 * Next.js 16 names this file `proxy.ts` (the former `middleware.ts`).
 *
 * Responsibilities, deliberately narrow:
 *   1. Refresh the Supabase session cookie on every matched request.
 *   2. Answer "is this person signed in?" and bounce them to /login if not.
 *
 * It does NOT decide roles. Authorisation ("is this person an authority?")
 * happens in the page/layout via lib/auth.ts, where a denial can render a
 * proper explanation instead of a bare redirect, and where the check sits next
 * to the data it protects.
 */

/** Routes that require a signed-in user of any role. */
const PROTECTED_PREFIXES = ["/report", "/reports", "/incidents", "/dashboard", "/account"];

/** Routes that make no sense once you are already signed in. */
const AUTH_ONLY_PREFIXES = ["/login", "/signup"];

function matches(pathname: string, prefixes: string[]) {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export async function proxy(request: NextRequest) {
  const { response, user } = await updateSession(request);
  const { pathname, search } = request.nextUrl;

  if (!user && matches(pathname, PROTECTED_PREFIXES)) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = "";
    login.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(login);
  }

  if (user && matches(pathname, AUTH_ONLY_PREFIXES)) {
    const home = request.nextUrl.clone();
    home.pathname = "/reports";
    home.search = "";
    return NextResponse.redirect(home);
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Everything except static assets and image files. Auth cookies must be
     * refreshed on normal page navigations, not on every .svg request.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
