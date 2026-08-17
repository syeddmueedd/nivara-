"use client";

import { useEffect } from "react";
import Link from "next/link";
import { NivaraMark } from "@/components/nivara-mark";
import { SiteFooter } from "@/components/site-footer";
import { APP_NAME } from "@/lib/constants";

/**
 * Route-level error boundary for everything under the root layout.
 *
 * Next.js requires this to be a Client Component, which means it cannot
 * import `SiteHeader` — that is an async Server Component that reads the
 * session via `next/headers`, and a Client Component may not pull that
 * module graph into the browser bundle at all (Next.js's build fails on the
 * boundary violation, it does not just misrender). This renders a plain,
 * static header bar with the same mark and height instead, and deliberately
 * does not try to read the session — that is exactly the kind of server work
 * that may have just thrown.
 *
 * Never shown for an expected condition — those render their own page
 * (`/forbidden`, `notFound()`, a `role="alert"` message inline). This only
 * fires for something genuinely unexpected, so the message stays generic and
 * never echoes `error.message` to the screen: a thrown error can carry
 * details (a query fragment, an internal id) that are safe to log but not to
 * show a citizen.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Server-side detail stays server-side. This is the one place a plain
    // console.error is correct — not app logic, a genuine crash report.
    console.error("NIVARA route error:", error);
  }, [error]);

  return (
    <>
      <header className="border-b border-slate-200 bg-white/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2.5 px-5">
          <NivaraMark />
          <span className="text-lg font-semibold tracking-tight text-slate-900">
            {APP_NAME}
          </span>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-5 py-20">
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03] p-8">
          <p className="font-mono text-xs uppercase tracking-widest text-risk-critical">
            Something went wrong
          </p>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-900">
            This page hit an unexpected error
          </h1>
          <p role="alert" className="mt-3 text-sm leading-relaxed text-slate-600">
            Nothing you did caused this, and nothing you had entered was lost.
            Try again, or head back and pick up where you left off.
          </p>
          {error.digest && (
            <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 font-mono text-xs text-slate-500">
              Reference: {error.digest}
            </p>
          )}

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={reset}
              className="inline-flex items-center justify-center rounded-xl bg-brand-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-800"
            >
              Try again
            </button>
            <Link
              href="/"
              className="inline-flex items-center justify-center rounded-xl bg-slate-100 px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-200"
            >
              Back to home
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
