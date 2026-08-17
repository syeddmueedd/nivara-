import { TARGET_MAX_EDGE } from "./validation";

export type PreparedImage = {
  blob: Blob;
  contentType: string;
  extension: string;
  width: number;
  height: number;
  originalBytes: number;
  finalBytes: number;
  /** False when the original was uploaded untouched (e.g. undecodable HEIC). */
  recompressed: boolean;
};

const EXTENSION_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
};

function extensionFor(type: string): string {
  return EXTENSION_BY_TYPE[type] ?? "jpg";
}

/**
 * Downscale a phone photo before upload.
 *
 * A modern phone camera produces 4–8 MB images. Uploading those over venue wifi
 * is slow and adds nothing: the vision model does not benefit from more than
 * ~1600px on the long edge, and the bucket caps at 10 MB.
 *
 * Runs entirely in the browser with the canvas API — no dependency.
 *
 * If the browser cannot decode the file (Safari HEIC on some platforms), the
 * original is returned untouched rather than failing the submission. The bucket
 * accepts HEIC, so the report still goes through.
 */
export async function prepareImage(file: File): Promise<PreparedImage> {
  const originalBytes = file.size;
  const fallback = (): PreparedImage => ({
    blob: file,
    contentType: file.type,
    extension: extensionFor(file.type),
    width: 0,
    height: 0,
    originalBytes,
    finalBytes: originalBytes,
    recompressed: false,
  });

  if (typeof createImageBitmap !== "function") return fallback();

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return fallback();
  }

  try {
    const longestEdge = Math.max(bitmap.width, bitmap.height);
    const scale = longestEdge > TARGET_MAX_EDGE ? TARGET_MAX_EDGE / longestEdge : 1;
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext("2d");
    if (!context) return fallback();

    context.drawImage(bitmap, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.82),
    );

    // Keep the original if recompression somehow made it bigger.
    if (!blob || blob.size >= originalBytes) return fallback();

    return {
      blob,
      contentType: "image/jpeg",
      extension: "jpg",
      width,
      height,
      originalBytes,
      finalBytes: blob.size,
      recompressed: true,
    };
  } finally {
    bitmap.close();
  }
}
