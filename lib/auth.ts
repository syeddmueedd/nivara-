import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/supabase/database.types";
import type { UserRole } from "@/lib/constants";

export type SessionContext = {
  userId: string;
  email: string | null;
  profile: Profile;
};

/**
 * The signed-in user together with their profile row, or null.
 *
 * Always resolves the user with supabase.auth.getUser(), which revalidates the
 * token server-side. Never read the role from anything the client sent.
 */
export async function getSessionContext(): Promise<SessionContext | null> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  // A confirmed user with no profile row means the signup trigger did not fire.
  // Treat it as unauthenticated rather than guessing a role.
  if (!profile) return null;

  return { userId: user.id, email: user.email ?? null, profile };
}

export function isAuthority(role: UserRole): boolean {
  return role === "authority" || role === "admin";
}

/** Require any signed-in user. Sends unauthenticated visitors to /login. */
export async function requireSession(
  returnTo = "/reports",
): Promise<SessionContext> {
  const session = await getSessionContext();
  if (!session) {
    redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  }
  return session;
}

/**
 * Require an authority or admin user.
 *
 * A signed-in citizen gets /forbidden — an explanation, not a login loop.
 * This is the authorisation check the proxy deliberately does not perform.
 */
export async function requireAuthority(
  returnTo = "/dashboard",
): Promise<SessionContext> {
  const session = await requireSession(returnTo);
  if (!isAuthority(session.profile.role)) {
    redirect("/forbidden?needs=authority");
  }
  return session;
}
