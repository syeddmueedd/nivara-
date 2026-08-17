import type { ReactNode } from "react";
import Link from "next/link";
import { NivaraMark } from "@/components/nivara-mark";
import { APP_NAME, APP_TAGLINE } from "@/lib/constants";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-slate-50">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-14">
        <Link href="/" className="mx-auto flex items-center gap-2.5">
          <NivaraMark />
          <span className="text-xl font-semibold tracking-tight text-slate-900">
            {APP_NAME}
          </span>
        </Link>
        <p className="mt-2 text-center text-sm text-slate-500">{APP_TAGLINE}</p>

        <div className="mt-8 rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/[0.03] p-7 shadow-sm">
          {children}
        </div>

        <p className="mt-6 text-center text-xs leading-relaxed text-slate-500">
          Hackathon prototype. Reports you submit are stored for the purposes of
          this demonstration only.
        </p>
      </main>
    </div>
  );
}
