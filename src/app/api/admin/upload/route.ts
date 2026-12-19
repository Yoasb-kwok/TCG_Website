import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { put } from "@vercel/blob";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import {
  IMAGE_DATA_URL_MAX_BYTES,
  IMAGE_UPLOAD_MAX_BYTES,
  declaredImageMimeAllowed,
  filesystemWriteFailed,
  imageBytesToDataUrl,
  imageUploadFolder,
  sniffImage,
} from "@/lib/image-upload";

export const runtime = "nodejs";

function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: NextRequest) {
  try {
    const authCheck = await requireAdmin();
    if (!authCheck.ok) return authCheck.response;

    const formData = await request.formData();
    const file = formData.get("file");
    const folder = imageUploadFolder(formData.get("folder"));

    if (!file || !(file instanceof File)) {
      return jsonError("請選擇圖片檔案", 400);
    }
    if (file.size <= 0) {
      return jsonError("圖片是空的", 400);
    }
    if (file.size > IMAGE_UPLOAD_MAX_BYTES) {
      return jsonError("圖片不得超過 4MB", 400);
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const sniffed = sniffImage(bytes);
    if (!sniffed) {
      return jsonError("僅支援 JPG、PNG、WebP、GIF", 400);
    }
    if (!declaredImageMimeAllowed(file.type, sniffed)) {
      return jsonError("圖片格式與檔案內容不符", 400);
    }

    const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${sniffed.ext}`;
    const pathname = `${folder}/${filename}`;

    if (process.env.BLOB_READ_WRITE_TOKEN) {
      try {
        const blob = await put(pathname, Buffer.from(bytes), {
          access: "public",
          contentType: sniffed.mime,
          token: process.env.BLOB_READ_WRITE_TOKEN,
        });
        return NextResponse.json({ url: blob.url });
      } catch (error) {
        console.error("banner blob upload failed", error);
      }
    }

    const tooLargeForDataUrl = "伺服器不能保存這張圖。請改用 1.5MB 以下的圖片，或貼上圖片網址。";
    // Files written into public/ on Vercel are never served, so go straight to the data URL.
    if (process.env.VERCEL) {
      if (bytes.byteLength > IMAGE_DATA_URL_MAX_BYTES) return jsonError(tooLargeForDataUrl, 500);
    } else {
      try {
        const dir = path.join(process.cwd(), "public", "uploads", folder);
        await mkdir(dir, { recursive: true });
        await writeFile(path.join(dir, filename), bytes);
        return NextResponse.json({ url: `/uploads/${folder}/${filename}` });
      } catch (error) {
        if (!filesystemWriteFailed(error) || bytes.byteLength > IMAGE_DATA_URL_MAX_BYTES) {
          const message = error instanceof Error ? error.message : "上傳失敗";
          return jsonError(bytes.byteLength > IMAGE_DATA_URL_MAX_BYTES ? tooLargeForDataUrl : message, 500);
        }
      }
    }

    return NextResponse.json({ url: imageBytesToDataUrl(bytes, sniffed.mime) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "上傳失敗";
    return jsonError(message, 500);
  }
}
