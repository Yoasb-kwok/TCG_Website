export const SHRINK_IMAGE_MIN_BYTES = 600_000;
export const SHRINK_IMAGE_MAX_EDGE = 1920;
export const SHRINK_IMAGE_QUALITY = 0.82;

export function shrinkTargetSize(width: number, height: number, maxEdge = SHRINK_IMAGE_MAX_EDGE) {
  const scale = Math.min(1, maxEdge / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Browser only. Re-encodes large photos as JPEG so they fit the base64 fallback used
 * when Blob storage is not configured. GIFs keep their animation and are left alone;
 * anything that fails to decode or does not get smaller is returned unchanged.
 */
export async function shrinkImageForUpload(file: File): Promise<File> {
  if (file.size <= SHRINK_IMAGE_MIN_BYTES || file.type === "image/gif") return file;
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const { width, height } = shrinkTargetSize(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return file;
    }
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", SHRINK_IMAGE_QUALITY),
    );
    if (!blob || blob.size >= file.size) return file;
    const name = `${file.name.replace(/\.[^.]+$/, "") || "photo"}.jpg`;
    return new File([blob], name, { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  }
}
