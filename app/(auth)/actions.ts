"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-redirect";

export type AuthFormState = {
  error?: string;
  notice?: string;
  /** Echoed back so the form does not clear the field the user just typed. */
  email?: string;
};

const MIN_PASSWORD_LENGTH = 8;

/**
 * Supabase auth errors are terse and sometimes leak account existence.
 * Translate them into something a citizen can act on without confirming
 * whether an email is registered.
 */
function friendlyAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "That email and password combination did not work. Check both and try again.";
  }
  if (lower.includes("email not confirmed")) {
    return "This account still needs to be confirmed. Check your inbox for the confirmation link.";
  }
  if (lower.includes("already registered") || lower.includes("already been registered")) {
    return "An account with this email already exists. Try signing in instead.";
  }
  if (lower.includes("rate limit") || lower.includes("too many")) {
    return "Too many attempts. Wait a minute and try again.";
  }
  if (lower.includes("password")) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  return "Something went wrong. Please try again.";
}

function readCredentials(formData: FormData) {
  return {
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    password: String(formData.get("password") ?? ""),
    fullName: String(formData.get("full_name") ?? "").trim(),
    next: safeNext(String(formData.get("next") ?? "")),
  };
}

export async function signInAction(
  _prevState: AuthFormState | undefined,
  formData: FormData,
): Promise<AuthFormState> {
  const { email, password, next } = readCredentials(formData);

  if (!email || !password) {
    return { error: "Enter your email and password.", email };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: friendlyAuthError(error.message), email };
  }

  revalidatePath("/", "layout");
  redirect(next);
}

export async function signUpAction(
  _prevState: AuthFormState | undefined,
  formData: FormData,
): Promise<AuthFormState> {
  const { email, password, fullName, next } = readCredentials(formData);

  if (!email || !password) {
    return { error: "Enter your email and a password.", email };
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
      email,
    };
  }

  const origin = (await headers()).get("origin") ?? "";
  const supabase = await createClient();

  // The role is NOT settable here. public.handle_new_user() hard-codes
  // 'citizen' regardless of what arrives in user metadata.
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName || null },
      emailRedirectTo: origin
        ? `${origin}/auth/callback?next=${encodeURIComponent(next)}`
        : undefined,
    },
  });

  if (error) {
    return { error: friendlyAuthError(error.message), email };
  }

  // With email confirmation enabled there is no session yet.
  if (!data.session) {
    return {
      notice:
        "Account created. Check your email for a confirmation link, then sign in.",
      email,
    };
  }

  revalidatePath("/", "layout");
  redirect(next);
}

export async function signOutAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}
