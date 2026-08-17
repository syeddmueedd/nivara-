import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { RiskBadge } from "@/components/risk-badge";
import { Reveal } from "@/components/motion/reveal";
import { MagneticButton } from "@/components/motion/magnetic-button";
import { CivicSignalPanel, type SignalPoint } from "@/components/home/civic-signal-panel";
import { PipelineSlider } from "@/components/home/pipeline-slider";
import { RISK_LEVELS, RISK_META } from "@/lib/constants";
import { IconArrowRight, IconMapPin, IconScale, IconShieldCheck } from "@/components/icons";
import { listPublicIncidents } from "@/lib/incidents/map-queries";

const TRUST_POINTS = [
  {
    icon: IconMapPin,
    title: "Privacy-aware locations",
    body: "Public views only ever show a rounded position. Exact coordinates stay with authorities.",
  },
  {
    icon: IconScale,
    title: "Transparent scoring",
    body: "Every factor behind a risk score is stored and shown — never a black-box number.",
  },
  {
    icon: IconShieldCheck,
    title: "Honest about demo data",
    body: "Simulated records are labelled as simulated everywhere they appear. Never presented as live data.",
  },
] as const;

/**
 * A small, fixed, clearly-fictional set shown only when `listPublicIncidents`
 * genuinely has nothing to say (a quiet city, or this build environment's own
 * blocked Supabase egress). `isLive: false` is passed alongside it so the
 * panel's own copy never claims this is real data.
 */
const FALLBACK_SIGNAL_POINTS: SignalPoint[] = [
  "low",
  "medium",
  "high",
  "critical",
  "low",
  "medium",
  "high",
  "medium",
].map((level, index) => ({
  id: `sample-${index}`,
  riskLevel: level as SignalPoint["riskLevel"],
  title: "Sample civic signal",
  areaLabel: null,
  isSimulated: true,
}));

export default async function HomePage() {
  // Reuses the same RLS-safe, already-audited public.public_incidents query
  // `/map` runs — coarse coordinates, no reporter data. A failure here (this
  // sandbox's blocked egress, or any other transient issue) falls back to a
  // small labelled preview set rather than ever breaking the homepage.
  const publicIncidents = await listPublicIncidents().catch(() => []);
  const isLive = publicIncidents.length > 0;
  const signalPoints: SignalPoint[] = isLive
    ? publicIncidents.slice(0, 18).map((incident) => ({
        id: incident.id,
        riskLevel: incident.riskLevel,
        title: incident.title,
        areaLabel: incident.areaName,
        isSimulated: incident.isSimulated,
      }))
    : FALLBACK_SIGNAL_POINTS;
  const urgentCount = publicIncidents.filter(
    (incident) => incident.riskLevel === "high" || incident.riskLevel === "critical",
  ).length;

  return (
    <>
      <SiteHeader variant="dark" />

      <main>
        {/* ---------------------------------------------------------- Hero */}
        <div className="bg-slate-950">
          <section className="relative overflow-hidden">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 opacity-[0.07]"
              style={{
                backgroundImage:
                  "linear-gradient(to right, white 1px, transparent 1px), linear-gradient(to bottom, white 1px, transparent 1px)",
                backgroundSize: "48px 48px",
                maskImage:
                  "radial-gradient(ellipse 80% 60% at 50% 0%, black 40%, transparent 100%)",
                WebkitMaskImage:
                  "radial-gradient(ellipse 80% 60% at 50% 0%, black 40%, transparent 100%)",
              }}
            />
            <div
              aria-hidden
              className="pointer-events-none absolute -top-40 left-1/2 size-[36rem] -translate-x-1/2 rounded-full bg-brand-500/20 blur-3xl"
            />

            <div className="relative mx-auto grid max-w-6xl gap-12 px-5 py-20 sm:py-28 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:gap-10">
              <div>
                <Reveal mode="mount" index={0} staggerMs={90}>
                  <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-brand-200 ring-1 ring-inset ring-white/15">
                    <span className="size-1.5 rounded-full bg-brand-400" />
                    Civic intelligence platform · demo data is simulated
                  </span>
                </Reveal>

                <h1 className="mt-6 max-w-xl text-4xl font-semibold tracking-tight text-white text-balance sm:text-6xl">
                  <Reveal as="span" mode="mount" index={1} staggerMs={90} className="block">
                    See the problem.
                  </Reveal>
                  <Reveal as="span" mode="mount" index={2} staggerMs={90} className="block">
                    Understand the risk.
                  </Reveal>
                  <Reveal as="span" mode="mount" index={3} staggerMs={90} className="block">
                    Improve the city.
                  </Reveal>
                </h1>

                <Reveal mode="mount" index={4} staggerMs={90}>
                  <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-300 text-pretty">
                    Waste piles up around drainage infrastructure long before anyone
                    files a complaint — and when complaints do arrive they are
                    duplicated, unranked and impossible to triage. NIVARA turns a
                    citizen&apos;s photo into structured evidence, a transparent risk
                    score and one prioritised incident on an authority&apos;s map.
                  </p>
                </Reveal>

                <Reveal mode="mount" index={5} staggerMs={90}>
                  <div className="mt-9 flex flex-col gap-3 sm:flex-row">
                    <MagneticButton
                      href="/report"
                      className="group relative isolate overflow-hidden rounded-xl bg-brand-500 px-6 py-3 text-base font-semibold text-slate-950 shadow-lg shadow-brand-500/20"
                    >
                      <span
                        aria-hidden
                        className="pointer-events-none absolute inset-0 -z-10 bg-brand-400 opacity-0 transition-opacity duration-200 ease-nivara group-hover:opacity-100"
                      />
                      <span
                        aria-hidden
                        className="pointer-events-none absolute inset-y-0 -left-1/3 -z-10 w-1/3 -translate-x-full bg-gradient-to-r from-transparent via-white/40 to-transparent opacity-0 transition-opacity duration-200 ease-nivara group-hover:opacity-100 group-hover:animate-[nivara-sweep_0.9s_ease-nivara]"
                      />
                      <span className="relative inline-flex items-center gap-2">
                        Report an issue
                        <IconArrowRight className="size-4 transition-transform duration-300 ease-nivara group-hover:translate-x-1" />
                      </span>
                    </MagneticButton>
                    <Link
                      href="/map"
                      className="group inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 px-6 py-3 text-base font-semibold text-white ring-1 ring-inset ring-white/20 transition-colors hover:bg-white/15"
                    >
                      Explore live map
                      <IconArrowRight className="size-4 transition-transform duration-300 ease-nivara group-hover:translate-x-1" />
                    </Link>
                  </div>
                </Reveal>

                <Reveal mode="mount" index={6} staggerMs={90}>
                  <dl className="mt-16 grid max-w-xl grid-cols-1 gap-px overflow-hidden rounded-2xl bg-white/10 sm:grid-cols-3">
                    {[
                      ["Under 30s", "to file a report from a phone"],
                      ["1 incident", "not ten duplicate tickets"],
                      ["Every factor", "behind a score is stored and shown"],
                    ].map(([stat, label]) => (
                      <div key={stat} className="bg-slate-950 px-6 py-5">
                        <dt className="text-2xl font-semibold text-white">{stat}</dt>
                        <dd className="mt-1 text-sm text-slate-400">{label}</dd>
                      </div>
                    ))}
                  </dl>
                </Reveal>
              </div>

              <Reveal mode="mount" index={3} staggerMs={90} variant="scale">
                <CivicSignalPanel
                  points={signalPoints}
                  totalCount={publicIncidents.length}
                  urgentCount={urgentCount}
                  isLive={isLive}
                />
              </Reveal>
            </div>
          </section>
        </div>

        {/* ------------------------------------------------------------- Trust */}
        <section className="mx-auto w-full max-w-6xl px-5 py-14">
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {TRUST_POINTS.map((point, index) => (
              // Reveal wraps the <li>'s content — a <ul> only permits <li> as
              // a direct child.
              <li
                key={point.title}
                className="flex h-full items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-900/[0.03] transition-shadow hover:shadow-md hover:shadow-slate-900/[0.06]"
              >
                <Reveal mode="scroll" index={index} staggerMs={100} className="flex items-start gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                    <point.icon className="size-4.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">{point.title}</p>
                    <p className="mt-0.5 text-sm leading-relaxed text-slate-600">
                      {point.body}
                    </p>
                  </div>
                </Reveal>
              </li>
            ))}
          </ul>
        </section>

        {/* ------------------------------------------------------------ Pipeline */}
        <section className="mx-auto w-full max-w-6xl px-5 py-16">
          <Reveal mode="scroll">
            <h2 className="text-sm font-semibold uppercase tracking-widest text-brand-700">
              How it works
            </h2>
            <p className="mt-3 max-w-2xl text-2xl font-semibold tracking-tight text-slate-900 text-balance sm:text-3xl">
              One photo becomes a ranked, explainable, trackable incident.
            </p>
          </Reveal>

          <PipelineSlider />
        </section>

        {/* --------------------------------------------------------- Risk legend */}
        <section className="border-y border-slate-200 bg-slate-50">
          <div className="mx-auto w-full max-w-6xl px-5 py-20">
            <Reveal mode="scroll">
              <h2 className="text-sm font-semibold uppercase tracking-widest text-brand-700">
                The risk engine
              </h2>
              <p className="mt-3 max-w-2xl text-2xl font-semibold tracking-tight text-slate-900 text-balance sm:text-3xl">
                Deterministic and weighted — never a black box.
              </p>
              <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-600">
                Blockage severity, standing water, repeat reports and area context
                each carry a documented weight. The individual factors are saved
                with every score, so an officer can see exactly why a drain was
                ranked above another one.
              </p>
            </Reveal>

            <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {RISK_LEVELS.map((level, index) => {
                const meta = RISK_META[level];
                return (
                  <Reveal key={level} mode="scroll" index={index} staggerMs={90} variant="scale">
                    <div className="h-full rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/[0.03] transition-shadow hover:shadow-md hover:shadow-slate-900/[0.06]">
                      <RiskBadge level={level} size="sm" />
                      <p className="mt-3 font-mono text-xs text-slate-500">
                        score {meta.range[0]}–{meta.range[1]}
                      </p>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600">
                        {meta.meaning}
                      </p>
                    </div>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------- Closing */}
        <section className="mx-auto w-full max-w-6xl px-5 py-20">
          <Reveal mode="scroll" variant="scale">
            <div className="rounded-3xl bg-slate-950 px-8 py-14 text-center sm:px-16">
              <h2 className="text-2xl font-semibold tracking-tight text-white text-balance sm:text-3xl">
                Seen a drain choked with waste?
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-slate-300">
                It takes one photo. NIVARA handles the classification, the ranking
                and the routing.
              </p>
              <Link
                href="/report"
                className="group mt-8 inline-flex items-center justify-center gap-2 rounded-xl bg-brand-500 px-6 py-3 text-base font-semibold text-slate-950 transition-colors hover:bg-brand-400"
              >
                Report a blocked drain
                <IconArrowRight className="size-4 transition-transform duration-300 ease-nivara group-hover:translate-x-1" />
              </Link>
            </div>
          </Reveal>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
