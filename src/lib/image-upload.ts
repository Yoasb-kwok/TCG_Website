export const IMAGE_UPLOAD_MAX_BYTES = 4 * 1024 * 1024;
export const IMAGE_DATA_URL_MAX_BYTES = 1_500_000;
/** Base64 of IMAGE_DATA_URL_MAX_BYTES plus the longest `data:image/...;base64,` prefix. */
export const IMAGE_DATA_URL_MAX_CHARS = Math.ceil(IMAGE_DATA_URL_MAX_BYTES / 3) * 4 + 32;

const SAFE_IMAGE_DATA_URL = /^data:image\/(?:png|jpeg|jpg|webp|gif|avif);base64,[A-Za-z0-9+/]+={0,2}$/;

/** Raster images only: `data:image/svg+xml` can carry script. */
export function isSafeImageDataUrl(url: string): boolean {
  return url.length <= IMAGE_DATA_URL_MAX_CHARS && SAFE_IMAGE_DATA_URL.test(url);
}

export const IMAGE_UPLOAD_FOLDERS = ["products", "banners", "services", "brand", "community"] as const;
export type ImageUploadFolder = (typeof IMAGE_UPLOAD_FOLDERS)[number];

export type SniffedImage = {
  ext: "jpg" | "png" | "gif" | "webp";
  mime: "image/jpeg" | "image/png" | "image/gif" | "image/webp";
};

const MIME_ALIAS: Record<string, SniffedImage["mime"] | ""> = {
  "image/jpeg": "image/jpeg",
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/png": "image/png",
  "image/gif": "image/gif",
  "image/webp": "image/webp",
  "": "",
};

export function imageUploadFolder(value: unknown): ImageUploadFolder {
  return IMAGE_UPLOAD_FOLDERS.includes(value as ImageUploadFolder)
    ? (value as ImageUploadFolder)
    : "products";
}

/** Magic bytes only. A declared MIME that does not match is rejected by the caller. */
export function sniffImage(bytes: Uint8Array): SniffedImage | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" };
  }
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return { ext: "gif", mime: "image/gif" };
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: "webp", mime: "image/webp" };
  }
  return null;
}

export function declaredImageMimeAllowed(type: string, sniffed: SniffedImage): boolean {
  const declared = MIME_ALIAS[type.trim().toLowerCase()];
  if (declared === undefined) return false;
  if (!declared) return true;
  return declared === sniffed.mime;
}

export function filesystemWriteFailed(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === "EROFS" || code === "EPERM" || code === "EACCES" || code === "ENOENT" || code === "ENOTDIR";
}

export function imageBytesToDataUrl(bytes: Uint8Array, mime: SniffedImage["mime"]): string {
  const buffer = Buffer.from(bytes);
  return `data:${mime};base64,${buffer.toString("base64")}`;
}

/**
 * Never calls Response.json(). An empty or HTML platform error becomes a message
 * instead of "Unexpected end of JSON input".
 */
export async function readUploadResponse(
  res: Response,
): Promise<{ url: string } | { error: string }> {
  let text = "";
  try {
    text = await res.text();
  } catch {
    return { error: `上傳失敗（${res.status || "網絡"}）` };
  }
  if (!text.trim()) {
    return {
      error: res.ok ? "伺服器沒有回傳圖片網址" : `上傳失敗（${res.status}）`,
    };
  }
  try {
    const data = JSON.parse(text) as { url?: unknown; error?: unknown };
    if (!res.ok) {
      return {
        error:
          typeof data.error === "string" && data.error
            ? data.error
            : `上傳失敗（${res.status}）`,
      };
    }
    if (typeof data.url !== "string" || !data.url) {
      return { error: "伺服器沒有回傳圖片網址" };
    }
    return { url: data.url };
  } catch {
    return { error: res.ok ? "伺服器回應格式錯誤" : `上傳失敗（${res.status}）` };
  }
}
