import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { IncidentMap } from "@/components/map/incident-map";
import { listPublicIncidents } from "@/lib/incidents/map-queries";
import { IconShieldCheck } from "@/components/icons";

export const metadata: Metadata = {
  title: "Public incident map",
  description:
    "Reported drainage blockages across the city, shown at approximate positions.",
};

/**
 * Open to everyone, signed in or not.
 *
 * It reads `public.public_incidents`, so an anonymous visitor and a signed-in
 * authority see exactly the same rounded positions here — the coarse view is a
 * property of the data, not of who is looking. Operational coordinates live on
 * the authority map.
 */
export default async function PublicMapPage() {
  const incidents = await listPublicIncidents();

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-14">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-900">
          Public incident map
        </h1>
        <p className="mt-3 max-w-2xl text-slate-600">
          Every blocked drain reported through NIVARA, ranked by a transparent
          risk score. Positions are rounded to roughly 110 metres so a report can
          never be traced back to the doorstep it was taken outside.
        </p>
        <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-risk-low-soft px-3 py-1 text-xs font-medium text-risk-low">
          <IconShieldCheck className="size-3.5" />
          Positions rounded for privacy
        </p>

        <div className="mt-8">
          <IncidentMap incidents={incidents} mode="public" />
        </div>

        <div className="mt-8 rounded-2xl border border-slate-200 bg-slate-50 p-5">
          <p className="text-sm text-slate-600">
            Spotted one that is not here?{" "}
            <Link
              href="/report"
              className="font-semibold text-brand-700 hover:text-brand-800"
            >
              Report a blocked drain
            </Link>{" "}
            — one photo is enough.
          </p>
        </div>

        <p className="mt-6 text-xs leading-relaxed text-slate-500">
          Map data © OpenStreetMap contributors, rendered with Leaflet. Hackathon
          prototype: risk scores come from a scoring model built for this project
          and are not official municipal predictions. Records marked as simulated
          are demonstration data.
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
