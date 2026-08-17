import Link from "next/link";
import { APP_NAME, APP_TAGLINE } from "@/lib/constants";
import { NivaraMark } from "@/components/nivara-mark";

const FOOTER_LINKS = [
  { href: "/report", label: "Report a drain" },
  { href: "/map", label: "Public map" },
  { href: "/login", label: "Sign in" },
] as const;

export function SiteFooter() {
  return (
    <footer className="relative mt-auto overflow-hidden border-t border-slate-200 bg-slate-50">
      {/* An almost-imperceptible drifting grid — background-position only, so
          it costs nothing to paint and never competes with the links above it. */}
      <div
        aria-hidden
        className="nivara-grid-drift pointer-events-none absolute inset-0 text-brand-700 opacity-[0.035]"
        style={{
          backgroundImage:
            "linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />

      <div className="relative mx-auto max-w-6xl px-5 py-10">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-center gap-2.5">
            <NivaraMark className="size-6" />
            <div>
              <p className="text-sm font-semibold text-slate-900">{APP_NAME}</p>
              <p className="text-xs text-slate-500">{APP_TAGLINE}</p>
            </div>
          </div>

          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
            {FOOTER_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-sm font-medium text-slate-600 transition-colors hover:text-brand-700"
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>

        <p className="mt-6 max-w-2xl text-xs leading-relaxed text-slate-500">
          Hackathon prototype. Risk scores are produced by a transparent scoring
          model built for this project — they are not official municipal
          predictions. Demonstration records are simulated and labelled as such.
        </p>
      </div>
    </footer>
  );
}
