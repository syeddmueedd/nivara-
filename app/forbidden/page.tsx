import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { getSessionContext } from "@/lib/auth";

export const metadata: Metadata = { title: "Access needed" };

export default async function ForbiddenPage({
  searchParams,
}: {
  searchParams: Promise<{ needs?: string }>;
}) {
  const [{ needs }, session] = await Promise.all([
    searchParams,
    getSessionContext(),
  ]);

  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-5 py-20">
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03] p-8">
          <p className="font-mono text-xs uppercase tracking-widest text-risk-medium">
            403 · Access needed
          </p>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-900">
            {needs === "authority"
              ? "The dashboard is for authority accounts"
              : "You do not have access to that page"}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            {needs === "authority"
              ? "You are signed in as a citizen reporter, which is the role every new account starts with. Authority access is granted by an administrator — it can never be self-assigned."
              : "Your account does not have permission for this area."}
          </p>

          {session && (
            <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
              Signed in as{" "}
              <span className="font-medium text-slate-900">
                {session.profile.full_name || session.email}
              </span>{" "}
              · role{" "}
              <span className="font-mono text-xs">{session.profile.role}</span>
            </p>
          )}

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/reports"
              className="inline-flex items-center justify-center rounded-xl bg-brand-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-800"
            >
              Go to my reports
            </Link>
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
