import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth/auth-form";
import { signInAction } from "../actions";
import { safeNext } from "@/lib/safe-redirect";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;
  const next = safeNext(params.next);

  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight text-slate-900">
        Sign in
      </h1>
      <p className="mt-1 mb-6 text-sm text-slate-600">
        Report a blocked drain, or triage the queue.
      </p>

      {params.error === "confirm" && (
        <p
          role="alert"
          className="mb-4 rounded-xl bg-risk-medium-soft px-4 py-3 text-sm text-risk-medium"
        >
          That confirmation link is invalid or has expired. Request a new one by
          signing up again with the same email.
        </p>
      )}

      <AuthForm mode="signin" action={signInAction} next={next} />

      <p className="mt-6 text-center text-sm text-slate-600">
        No account yet?{" "}
        <Link
          href={`/signup?next=${encodeURIComponent(next)}`}
          className="font-semibold text-brand-700 hover:text-brand-800"
        >
          Create one
        </Link>
      </p>
    </>
  );
}
