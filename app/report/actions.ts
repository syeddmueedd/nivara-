"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  REPORT_BUCKET,
  validateCoordinates,
  validateDescription,
  validateImagePath,
} from "@/lib/reports/validation";
import { AREA_MATCH_RADIUS_METRES, distanceMetres } from "@/lib/reports/geo";

export type CreateReportState = { error?: string } | undefined;

/**
 * Creates the report row for a photo the browser has already uploaded to the
 * private bucket.
 *
 * The image never passes through this server: the client uploads it straight to
 * Supabase Storage, where the bucket policy only lets a user write inside their
 * own `<uid>/` folder. This action then re-checks ownership and the object's
 * existence before trusting the path.
 *
 * Everything here runs as the signed-in user, so Row Level Security is in force
 * for every statement. The service-role key is deliberately not used anywhere
 * in the citizen flow.
 */
export async function createReportAction(
  _prev: CreateReportState,
  formData: FormData,
): Promise<CreateReportState> {
  const session = await requireSession("/report");
  const supabase = await createClient();

  const imagePath = String(formData.get("image_path") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const addressText = String(formData.get("address_text") ?? "").trim();
  const latRaw = String(formData.get("lat") ?? "");
  const lngRaw = String(formData.get("lng") ?? "");
  const accuracyRaw = String(formData.get("accuracy_m") ?? "");

  const lat = latRaw === "" ? null : Number(latRaw);
  const lng = lngRaw === "" ? null : Number(lngRaw);

  // --- validation (the client checked too; this is the copy that counts) ----
  if (!imagePath) {
    return { error: "Add a photo of the drain before submitting." };
  }

  const pathCheck = validateImagePath(imagePath, session.userId);
  if (!pathCheck.ok) return { error: pathCheck.message };

  const coordCheck = validateCoordinates(lat, lng);
  if (!coordCheck.ok) return { error: coordCheck.message };

  const descriptionCheck = validateDescription(description);
  if (!descriptionCheck.ok) return { error: descriptionCheck.message };

  // --- the uploaded object must actually exist and be readable by this user --
  // createSignedUrl fails for a missing object and for one the storage policy
  // will not let this user read, so it doubles as an ownership check.
  const { error: objectError } = await supabase.storage
    .from(REPORT_BUCKET)
    .createSignedUrl(imagePath, 60);

  if (objectError) {
    return {
      error: "We could not find that uploaded photo. Please choose it again.",
    };
  }

  // --- attribute the report to a ward, when one is close enough -------------
  // area_context is empty until the demo data phase, so this degrades to null.
  let areaId: string | null = null;
  const { data: areas } = await supabase
    .from("area_context")
    .select("id, centroid_lat, centroid_lng");

  if (areas && areas.length > 0) {
    let best: { id: string; distance: number } | null = null;
    for (const area of areas) {
      const distance = distanceMetres(
        lat as number,
        lng as number,
        area.centroid_lat,
        area.centroid_lng,
      );
      if (!best || distance < best.distance) best = { id: area.id, distance };
    }
    if (best && best.distance <= AREA_MATCH_RADIUS_METRES) areaId = best.id;
  }

  const accuracy = accuracyRaw === "" ? null : Number(accuracyRaw);

  const { data: inserted, error: insertError } = await supabase
    .from("reports")
    .insert({
      reporter_id: session.userId,
      image_path: imagePath,
      description: description || null,
      lat: lat as number,
      lng: lng as number,
      accuracy_m:
        accuracy !== null && Number.isFinite(accuracy) && accuracy >= 0
          ? Math.min(accuracy, 999999)
          : null,
      address_text: addressText || null,
      area_id: areaId,
      // Stays 'submitted' until Phase 6 runs the vision model. The report is
      // durably persisted first, so a failing analysis can never lose evidence.
      status: "submitted",
    })
    .select("id")
    .single();

  if (insertError || !inserted) {
    return {
      error:
        "Your photo uploaded but the report could not be saved. Please try submitting again.",
    };
  }

  revalidatePath("/reports");
  redirect(`/reports/${inserted.id}?new=1`);
}
