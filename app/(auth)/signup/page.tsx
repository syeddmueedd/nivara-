import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth/auth-form";
import { signUpAction } from "../actions";
import { safeNext } from "@/lib/safe-redirect";

export const metadata: Metadata = { title: "Create an account" };

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const next = safeNext(params.next);

  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight text-slate-900">
        Create an account
      </h1>
      <p className="mt-1 mb-6 text-sm text-slate-600">
        Takes a few seconds. New accounts are citizen reporters — authority
        access is granted by an administrator.
      </p>

      <AuthForm mode="signup" action={signUpAction} next={next} />

      <p className="mt-6 text-center text-sm text-slate-600">
        Already have an account?{" "}
        <Link
          href={`/login?next=${encodeURIComponent(next)}`}
          className="font-semibold text-brand-700 hover:text-brand-800"
        >
          Sign in
        </Link>
      </p>
    </>
  );
}
