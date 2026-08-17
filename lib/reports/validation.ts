/**
 * Shared validation rules for citizen reports.
 *
 * Imported by BOTH the client form and the server action on purpose. The client
 * copy exists to give fast feedback; the server copy is the one that actually
 * protects the database. Never rely on the client having run these.
 */

export const REPORT_BUCKET = "report-images";

/** Must stay <= the bucket's file_size_limit in migration 006. */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

/** Must stay a subset of the bucket's allowed_mime_types in migration 006. */
export const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
] as const;

export const MAX_DESCRIPTION_LENGTH = 1000; // matches the CHECK on reports.description

/** Longest edge, in pixels, after client-side downscaling. */
export const TARGET_MAX_EDGE = 1600;

export type ValidationResult = { ok: true } | { ok: false; message: string };

export function validateImageFile(file: {
  type: string;
  size: number;
}): ValidationResult {
  if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return {
      ok: false,
      message: "That file type is not supported. Use a JPEG, PNG or WebP photo.",
    };
  }
  if (file.size <= 0) {
    return { ok: false, message: "That file appears to be empty." };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      message: `Photo is too large (${formatBytes(file.size)}). The limit is ${formatBytes(MAX_IMAGE_BYTES)}.`,
    };
  }
  return { ok: true };
}

export function validateCoordinates(
  lat: number | null,
  lng: number | null,
): ValidationResult {
  if (lat === null || lng === null || Number.isNaN(lat) || Number.isNaN(lng)) {
    return {
      ok: false,
      message: "Add a location — use your current position or paste coordinates.",
    };
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return { ok: false, message: "Those coordinates are outside the valid range." };
  }
  // 0,0 is in the Atlantic. It is almost always an unset value, not a real one.
  if (lat === 0 && lng === 0) {
    return { ok: false, message: "That location looks unset. Try again." };
  }
  return { ok: true };
}

export function validateDescription(value: string): ValidationResult {
  if (value.length > MAX_DESCRIPTION_LENGTH) {
    return {
      ok: false,
      message: `Description is too long (${value.length} characters). The limit is ${MAX_DESCRIPTION_LENGTH}.`,
    };
  }
  return { ok: true };
}

/**
 * A storage path must be `<owner-uuid>/<uuid>.<ext>`.
 *
 * The storage policy already restricts writes to the user's own folder, but the
 * reports row is inserted separately — without this check a user could upload
 * to their own folder and then claim a path belonging to somebody else.
 */
const IMAGE_PATH_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-z-]+\.(jpg|jpeg|png|webp|heic)$/i;

export function validateImagePath(
  path: string,
  ownerId: string,
): ValidationResult {
  if (!IMAGE_PATH_RE.test(path)) {
    return { ok: false, message: "The uploaded photo reference is malformed." };
  }
  if (!path.startsWith(`${ownerId}/`)) {
    return { ok: false, message: "That photo does not belong to your account." };
  }
  return { ok: true };
}

/**
 * Accepts anything a person is likely to paste:
 *   "19.1136, 72.8697"
 *   "19.1136 72.8697"
 *   https://www.google.com/maps/@19.1136,72.8697,17z
 *   https://maps.google.com/?q=19.1136,72.8697
 *   ...!3d19.1136!4d72.8697
 *
 * Short links (maps.app.goo.gl) cannot be resolved without a network call, so
 * they are rejected with a message telling the user what to paste instead.
 */
export function parseCoordinates(
  input: string,
): { lat: number; lng: number } | null {
  const text = input.trim();
  if (!text) return null;

  // Order matters. A Google Maps *place* URL carries both the map viewport
  // centre (@lat,lng) and the pinned place itself (!3d…!4d…). The pin is the
  // drain; the viewport centre can be hundreds of metres away. Check the pin
  // first.
  const patterns = [
    /!3d(-?\d{1,3}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/, // place pin
    /[?&]q=(-?\d{1,3}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/, // ?q=lat,lng
    /@(-?\d{1,3}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/, // /maps/@lat,lng viewport
    /^(-?\d{1,3}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/, // bare pair
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      const lat = Number(match[1]);
      const lng = Number(match[2]);
      if (validateCoordinates(lat, lng).ok) return { lat, lng };
    }
  }
  return null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatCoordinate(value: number): string {
  return value.toFixed(5);
}
