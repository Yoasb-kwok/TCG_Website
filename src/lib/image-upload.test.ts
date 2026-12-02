import assert from "node:assert/strict";
import test from "node:test";
import {
  declaredImageMimeAllowed,
  filesystemWriteFailed,
  imageUploadFolder,
  readUploadResponse,
  sniffImage,
} from "./image-upload";

test("sniffs the four banner image types and rejects text", () => {
  assert.equal(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff, 0x00]))?.ext, "jpg");
  assert.equal(
    sniffImage(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))?.mime,
    "image/png",
  );
  assert.equal(sniffImage(Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]))?.ext, "gif");
  const webp = new Uint8Array(12);
  webp.set([0x52, 0x49, 0x46, 0x46], 0);
  webp.set([0x57, 0x45, 0x42, 0x50], 8);
  assert.equal(sniffImage(webp)?.ext, "webp");
  assert.equal(sniffImage(Uint8Array.from([0x3c, 0x68, 0x74, 0x6d, 0x6c])), null);
});

test("rejects a MIME that does not match the bytes", () => {
  const png = sniffImage(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  assert.ok(png);
  assert.equal(declaredImageMimeAllowed("image/png", png), true);
  assert.equal(declaredImageMimeAllowed("image/jpeg", png), false);
  assert.equal(declaredImageMimeAllowed("", png), true);
  assert.equal(imageUploadFolder("banners"), "banners");
  assert.equal(imageUploadFolder("brand"), "brand");
  assert.equal(imageUploadFolder("../etc"), "products");
});

test("treats a read-only filesystem as a failed local write", () => {
  assert.equal(filesystemWriteFailed(Object.assign(new Error("ro"), { code: "EROFS" })), true);
  assert.equal(filesystemWriteFailed(new Error("other")), false);
});

test("turns an empty upload response into a message", async () => {
  const empty = await readUploadResponse(new Response(null, { status: 500 }));
  assert.deepEqual(empty, { error: "上傳失敗（500）" });
  const html = await readUploadResponse(
    new Response("<html>error</html>", { status: 413 }),
  );
  assert.equal("error" in html && html.error, "上傳失敗（413）");
  const ok = await readUploadResponse(Response.json({ url: "/uploads/banners/a.png" }));
  assert.deepEqual(ok, { url: "/uploads/banners/a.png" });
});
