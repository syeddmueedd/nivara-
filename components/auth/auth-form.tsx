"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import type { AuthFormState } from "@/app/(auth)/actions";

type AuthFormProps = {
  mode: "signin" | "signup";
  action: (
    state: AuthFormState | undefined,
    formData: FormData,
  ) => Promise<AuthFormState>;
  next: string;
};

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="mt-2 inline-flex w-full items-center justify-center rounded-xl bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {pending ? "Working…" : label}
    </button>
  );
}

export function AuthForm({ mode, action, next }: AuthFormProps) {
  const [state, formAction] = useActionState<AuthFormState | undefined, FormData>(
    action,
    undefined,
  );

  const isSignUp = mode === "signup";

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="next" value={next} />

      {state?.error && (
        <p
          role="alert"
          className="rounded-xl bg-risk-critical-soft px-4 py-3 text-sm text-risk-critical"
        >
          {state.error}
        </p>
      )}

      {state?.notice && (
        <p
          role="status"
          className="rounded-xl bg-risk-low-soft px-4 py-3 text-sm text-risk-low"
        >
          {state.notice}
        </p>
      )}

      {isSignUp && (
        <div>
          <label
            htmlFor="full_name"
            className="block text-sm font-medium text-slate-700"
          >
            Full name <span className="font-normal text-slate-500">(optional)</span>
          </label>
          <input
            id="full_name"
            name="full_name"
            type="text"
            autoComplete="name"
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500"
            placeholder="Asha Ramesh"
          />
        </div>
      )}

      <div>
        <label htmlFor="email" className="block text-sm font-medium text-slate-700">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          defaultValue={state?.email}
          className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500"
          placeholder="you@example.com"
        />
      </div>

      <div>
        <label
          htmlFor="password"
          className="block text-sm font-medium text-slate-700"
        >
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={isSignUp ? 8 : undefined}
          autoComplete={isSignUp ? "new-password" : "current-password"}
          aria-describedby={isSignUp ? "password-hint" : undefined}
          className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-500"
        />
        {isSignUp && (
          <p id="password-hint" className="mt-1.5 text-xs text-slate-500">
            At least 8 characters.
          </p>
        )}
      </div>

      <SubmitButton label={isSignUp ? "Create account" : "Sign in"} />
    </form>
  );
}
