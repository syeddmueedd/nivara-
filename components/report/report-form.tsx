"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";
import { prepareImage } from "@/lib/reports/prepare-image";
import {
  MAX_DESCRIPTION_LENGTH,
  REPORT_BUCKET,
  formatBytes,
  formatCoordinate,
  parseCoordinates,
  validateCoordinates,
  validateImageFile,
} from "@/lib/reports/validation";
import { createReportAction, type CreateReportState } from "@/app/report/actions";
import { LocationPicker } from "@/components/map/location-picker";
import { IconCamera, IconClipboardList, IconMapPin, IconUploadCloud } from "@/components/icons";
import { StepProgress } from "@/components/report/step-progress";
import { cn } from "@/lib/utils";

type Coords = { lat: number; lng: number; accuracy: number | null };

/**
 * "saving" is not a member of this union: once the photo is uploaded the server
 * action owns the request, and React's own `isPending` reports that phase. That
 * keeps a single source of truth and avoids setting state during render.
 */
type Stage = "idle" | "preparing" | "uploading";

const STAGE_LABEL = {
  preparing: "Preparing photo…",
  uploading: "Uploading photo…",
  saving: "Saving report…",
} as const;

export function ReportForm({ userId }: { userId: string }) {
  const [serverState, dispatch, isSaving] = useActionState<
    CreateReportState,
    FormData
  >(createReportAction, undefined);

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [sizeNote, setSizeNote] = useState<string | null>(null);

  const [coords, setCoords] = useState<Coords | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationHint, setLocationHint] = useState<string | null>(null);

  const [description, setDescription] = useState("");
  const [addressText, setAddressText] = useState("");

  const [stage, setStage] = useState<Stage>("idle");
  const [clientError, setClientError] = useState<string | null>(null);

  const [dragActive, setDragActive] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const busy = stage !== "idle" || isSaving;
  const error = clientError ?? serverState?.error ?? null;
  const activeStep: keyof typeof STAGE_LABEL | null = isSaving
    ? "saving"
    : stage === "idle"
      ? null
      : stage;

  const progressStep = isSaving
    ? "submit"
    : !file
      ? "photo"
      : !coords
        ? "location"
        : "detail";

  /* ------------------------------------------------------------------ photo */

  /** The one place a picked File becomes form state — used by both the file
   *  input's onChange and drag-and-drop, so the two selection paths can
   *  never validate differently. */
  function applyFile(picked: File | null, resetInput?: () => void) {
    setClientError(null);
    setSizeNote(null);

    if (!picked) {
      setFile(null);
      setPreviewUrl(null);
      return;
    }

    const check = validateImageFile(picked);
    if (!check.ok) {
      setClientError(check.message);
      setFile(null);
      setPreviewUrl(null);
      resetInput?.();
      return;
    }

    setFile(picked);
    setPreviewUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(picked);
    });
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    applyFile(event.target.files?.[0] ?? null, () => {
      event.target.value = "";
    });
  }

  function handleDrop(event: React.DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragActive(false);
    if (busy) return;
    applyFile(event.dataTransfer.files?.[0] ?? null);
  }

  function clearPhoto() {
    setFile(null);
    setSizeNote(null);
    setPreviewUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  /* --------------------------------------------------------------- location */

  function useCurrentLocation() {
    setClientError(null);
    if (!("geolocation" in navigator)) {
      setLocationHint(
        "This browser cannot share your location. Paste coordinates below instead.",
      );
      return;
    }

    setLocating(true);
    setLocationHint(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoords({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: Number.isFinite(position.coords.accuracy)
            ? Math.round(position.coords.accuracy)
            : null,
        });
        setLocating(false);
      },
      (positionError) => {
        setLocating(false);
        setLocationHint(
          positionError.code === positionError.PERMISSION_DENIED
            ? "Location permission was declined. Paste coordinates below instead."
            : "Could not get a location fix. Paste coordinates below instead.",
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  }

  function handleManualCoordinates(value: string) {
    const parsed = parseCoordinates(value);
    if (parsed) {
      setCoords({ ...parsed, accuracy: null });
      setLocationHint(null);
      setClientError(null);
    } else if (value.trim().length > 0) {
      setLocationHint(
        value.includes("goo.gl")
          ? "Short Google Maps links cannot be read. Open the link, long-press the pin, and copy the numbers."
          : "Could not read coordinates from that. Try “19.1136, 72.8697”.",
      );
    }
  }

  /* ----------------------------------------------------------------- submit */

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setClientError(null);

    if (!file) {
      setClientError("Add a photo of the drain before submitting.");
      return;
    }
    const coordCheck = validateCoordinates(coords?.lat ?? null, coords?.lng ?? null);
    if (!coordCheck.ok) {
      setClientError(coordCheck.message);
      return;
    }

    try {
      setStage("preparing");
      const prepared = await prepareImage(file);
      if (prepared.recompressed) {
        setSizeNote(
          `${formatBytes(prepared.originalBytes)} → ${formatBytes(prepared.finalBytes)} (${prepared.width}×${prepared.height})`,
        );
      }

      setStage("uploading");
      const supabase = createClient();
      const objectPath = `${userId}/${crypto.randomUUID()}.${prepared.extension}`;

      const { error: uploadError } = await supabase.storage
        .from(REPORT_BUCKET)
        .upload(objectPath, prepared.blob, {
          contentType: prepared.contentType,
          upsert: false,
        });

      if (uploadError) {
        setStage("idle");
        setClientError(
          "The photo could not be uploaded. Check your connection and try again.",
        );
        return;
      }

      // Hand off to the server action; isSaving drives the label from here.
      setStage("idle");
      const payload = new FormData();
      payload.set("image_path", objectPath);
      payload.set("lat", String(coords!.lat));
      payload.set("lng", String(coords!.lng));
      if (coords!.accuracy !== null) {
        payload.set("accuracy_m", String(coords!.accuracy));
      }
      payload.set("description", description.trim());
      payload.set("address_text", addressText.trim());

      // On success the action redirects, so this component unmounts.
      startTransition(() => dispatch(payload));
    } catch {
      setStage("idle");
      setClientError("Something went wrong preparing your report. Please try again.");
    }
  }

  const canSubmit = Boolean(file) && Boolean(coords) && !busy;

  return (
    <form onSubmit={handleSubmit} className="space-y-8" noValidate>
      <StepProgress current={progressStep} />

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-risk-critical-soft px-4 py-3 text-sm text-risk-critical"
        >
          {error}
        </p>
      )}

      {/* ---------------------------------------------------------- 1. photo */}
      <section>
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
            <IconCamera className="size-4" />
          </span>
          <h2 className="text-sm font-semibold text-slate-900">
            <span className="mr-1.5 font-mono text-xs text-brand-700">01</span>
            Photo of the drain
          </h2>
        </div>
        <p className="mt-1 text-sm text-slate-600">
          Stand back far enough that the drain and the waste around it are both
          visible.
        </p>

        {!previewUrl ? (
          <label
            onDragOver={(event) => {
              event.preventDefault();
              if (!busy) setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={cn(
              "group mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors duration-200 ease-nivara",
              dragActive
                ? "border-brand-500 bg-brand-50/70 ring-2 ring-brand-200"
                : "border-slate-300 bg-slate-50 hover:border-brand-400 hover:bg-brand-50/40",
              busy && "pointer-events-none opacity-60",
            )}
          >
            <span className="flex size-11 items-center justify-center rounded-full bg-white text-slate-500 ring-1 ring-inset ring-slate-200 transition-transform duration-200 ease-nivara group-hover:-translate-y-0.5">
              <IconUploadCloud className="size-5" />
            </span>
            <span className="mt-3 text-sm font-medium text-slate-900">
              {dragActive ? "Drop it here" : "Take a photo, drag one in, or choose one"}
            </span>
            <span className="mt-1 text-xs text-slate-500">
              JPEG, PNG or WebP · up to 10 MB
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic"
              capture="environment"
              className="sr-only"
              onChange={handleFileChange}
              disabled={busy}
            />
          </label>
        ) : (
          <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200 shadow-sm shadow-slate-900/[0.03]">
            {/* Local object URL, so next/image optimisation is bypassed. */}
            <Image
              src={previewUrl}
              alt="Selected drain photo"
              width={1200}
              height={800}
              unoptimized
              className="h-56 w-full bg-slate-100 object-cover"
            />
            <div className="flex items-center justify-between gap-3 bg-white px-4 py-3">
              <p className="min-w-0 text-xs text-slate-500">
                <span className="block truncate font-medium text-slate-700">
                  {file?.name}
                </span>
                {sizeNote ?? (file ? formatBytes(file.size) : null)}
              </p>
              <button
                type="button"
                onClick={clearPhoto}
                disabled={busy}
                className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-50"
              >
                Change
              </button>
            </div>
          </div>
        )}
      </section>

      {/* ------------------------------------------------------- 2. location */}
      <section>
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
            <IconMapPin className="size-4" />
          </span>
          <h2 className="text-sm font-semibold text-slate-900">
            <span className="mr-1.5 font-mono text-xs text-brand-700">02</span>
            Location
          </h2>
        </div>
        <p className="mt-1 text-sm text-slate-600">
          Authorities need this to dispatch a crew. Public views only ever show a
          rounded position.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={useCurrentLocation}
            disabled={busy || locating}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
          >
            {locating ? "Locating…" : "Use my current location"}
          </button>

          {coords && (
            <span className="rounded-xl bg-risk-low-soft px-3 py-2 font-mono text-xs text-risk-low">
              {formatCoordinate(coords.lat)}, {formatCoordinate(coords.lng)}
              {coords.accuracy !== null && ` · ±${coords.accuracy} m`}
            </span>
          )}
        </div>

        <div className="mt-4">
          <label
            htmlFor="manual_coords"
            className="block text-sm font-medium text-slate-700"
          >
            Or paste coordinates
          </label>
          <input
            id="manual_coords"
            type="text"
            inputMode="text"
            disabled={busy}
            onChange={(event) => handleManualCoordinates(event.target.value)}
            placeholder="19.1136, 72.8697  ·  or a Google Maps link"
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 disabled:bg-slate-50"
          />
          {locationHint && (
            <p className="mt-1.5 text-xs text-risk-medium">{locationHint}</p>
          )}
        </div>

        <LocationPicker
          lat={coords?.lat ?? null}
          lng={coords?.lng ?? null}
          disabled={busy}
          onPick={(pickedLat, pickedLng) => {
            setCoords({ lat: pickedLat, lng: pickedLng, accuracy: null });
            setLocationHint(null);
            setClientError(null);
          }}
        />
      </section>

      {/* ---------------------------------------------------------- 3. detail */}
      <section>
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
            <IconClipboardList className="size-4" />
          </span>
          <h2 className="text-sm font-semibold text-slate-900">
            <span className="mr-1.5 font-mono text-xs text-brand-700">03</span>
            What did you see?
          </h2>
        </div>

        <div className="mt-4">
          <label
            htmlFor="address_text"
            className="block text-sm font-medium text-slate-700"
          >
            Landmark <span className="font-normal text-slate-500">(optional)</span>
          </label>
          <input
            id="address_text"
            type="text"
            value={addressText}
            maxLength={200}
            disabled={busy}
            onChange={(event) => setAddressText(event.target.value)}
            placeholder="Outside Sai Medical, near the bus stop"
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 disabled:bg-slate-50"
          />
        </div>

        <div className="mt-4">
          <label
            htmlFor="description"
            className="block text-sm font-medium text-slate-700"
          >
            Description <span className="font-normal text-slate-500">(optional)</span>
          </label>
          <textarea
            id="description"
            rows={4}
            value={description}
            maxLength={MAX_DESCRIPTION_LENGTH}
            disabled={busy}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Drain completely covered with plastic bags. Water is pooling across the footpath."
            className="mt-1.5 w-full resize-y rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 disabled:bg-slate-50"
          />
          <p className="mt-1.5 text-right text-xs text-slate-500">
            {description.length}/{MAX_DESCRIPTION_LENGTH}
          </p>
        </div>
      </section>

      {/* ----------------------------------------------------------- submit */}
      <div className="border-t border-slate-200 pt-6">
        <button
          type="submit"
          disabled={!canSubmit}
          className="inline-flex w-full items-center justify-center gap-2.5 rounded-xl bg-brand-700 px-6 py-3 text-base font-semibold text-white transition-colors hover:bg-brand-800 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {busy && (
            <span aria-hidden className="relative flex size-2.5">
              <span className="nivara-pulse-ring absolute inline-flex size-2.5 rounded-full bg-white" />
              <span className="relative inline-flex size-2.5 rounded-full bg-white" />
            </span>
          )}
          {activeStep ? STAGE_LABEL[activeStep] : "Submit report"}
        </button>

        {busy && (
          <ol
            aria-live="polite"
            className="mt-4 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-slate-500"
          >
            {(["preparing", "uploading", "saving"] as const).map((step, index) => {
              const order = ["preparing", "uploading", "saving"] as const;
              const currentIndex = activeStep ? order.indexOf(activeStep) : -1;
              const done = index < currentIndex;
              const active = index === currentIndex;
              return (
                <li
                  key={step}
                  className={cn(
                    "rounded-full px-2.5 py-1",
                    done && "bg-risk-low-soft text-risk-low",
                    active && "bg-brand-50 font-medium text-brand-800",
                    !done && !active && "text-slate-500",
                  )}
                >
                  {done ? "✓ " : ""}
                  {STAGE_LABEL[step].replace("…", "")}
                </li>
              );
            })}
          </ol>
        )}

        {!busy && (
          <p className="mt-3 text-center text-xs text-slate-500">
            Your photo is stored privately. Only you and the responding authority
            can open it.
          </p>
        )}
      </div>
    </form>
  );
}
