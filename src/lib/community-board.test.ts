import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  COMMUNITY_PHOTO_LINK_MAX,
  isAllowedPhotoUrl,
  isMissingCommunityTable,
  parseCommunityDraft,
} from "./community-board";
import {
  EVENT_NEWS_HREF,
  EVENT_NEWS_LABEL,
  EVENT_NEWS_LEGACY_HREF,
  EVENT_NEWS_REQUEST_MAX_BYTES,
  EVENT_NEWS_TOO_LARGE_ERROR,
} from "./event-news";
import { IMAGE_DATA_URL_MAX_BYTES, IMAGE_DATA_URL_MAX_CHARS } from "./image-upload";
import { shrinkTargetSize } from "./shrink-image";

describe("parseCommunityDraft", () => {
  it("accepts a caption with uploaded photos and rejects public-looking junk", () => {
    const ok = parseCommunityDraft({
      caption: "  星期六店賽後合照  ",
      photoUrls: ["/uploads/community/a.jpg", "https://example.public.blob.vercel-storage.com/community/b.jpg"],
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.caption, "星期六店賽後合照");
      assert.equal(ok.photoUrls.length, 2);
    }
    assert.equal(parseCommunityDraft({ caption: "沒有照片", photoUrls: [] }).ok, false);
    assert.equal(parseCommunityDraft({ caption: "x", photoUrls: ["javascript:alert(1)"] }).ok, false);
    assert.equal(parseCommunityDraft({ caption: "x", photoUrls: ["/uploads/../secret"] }).ok, false);
    assert.equal(
      parseCommunityDraft({ caption: "x", photoUrls: Array.from({ length: 9 }, (_, i) => `/uploads/community/${i}.jpg`) })
        .ok,
      false,
    );
  });

  it("accepts the data URL /api/admin/upload returns on Vercel without Blob, for create and edit alike", () => {
    const fallback = `data:image/jpeg;base64,${Buffer.alloc(1_400_000, 7).toString("base64")}`;
    assert.ok(fallback.length > 1_500_000);
    const ok = parseCommunityDraft({ caption: "店賽", photoUrls: [fallback, "/uploads/community/a.jpg"] });
    assert.equal(ok.ok, true);
    if (ok.ok) assert.equal(ok.photoUrls[0], fallback);
  });

  it("names the photo that failed instead of a bare 照片網址不正確", () => {
    const result = parseCommunityDraft({ caption: "x", photoUrls: ["/uploads/community/a.jpg", "data:text/html,hi"] });
    assert.deepEqual(result, { ok: false, error: "第 2 張照片網址不正確，請移除後重新上傳" });
  });

  it("allows an empty caption when there is a photo", () => {
    const ok = parseCommunityDraft({ caption: "   ", photoUrls: ["/uploads/community/a.png"] });
    assert.deepEqual(ok, { ok: true, caption: "", photoUrls: ["/uploads/community/a.png"] });
  });
});

describe("isAllowedPhotoUrl", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString("base64");

  it("accepts raster data URLs, https and http links, and /uploads paths", () => {
    for (const url of [
      `data:image/png;base64,${png}`,
      `data:image/jpeg;base64,${png}`,
      `data:image/jpg;base64,${png}`,
      `data:image/webp;base64,${png}`,
      `data:image/gif;base64,${png}`,
      `data:image/avif;base64,${png}`,
      "https://example.public.blob.vercel-storage.com/community/b.jpg",
      "http://example.com/a.png",
      "/uploads/community/a.jpg",
    ]) {
      assert.equal(isAllowedPhotoUrl(url), true, url.slice(0, 40));
    }
  });

  it("rejects script-capable, non-image, malformed, empty and oversized URLs", () => {
    for (const url of [
      "",
      "javascript:alert(1)",
      `data:image/svg+xml;base64,${Buffer.from("<svg onload=alert(1)>").toString("base64")}`,
      "data:image/svg+xml,<svg onload=alert(1)>",
      "data:text/html;base64,PGgxPmhpPC9oMT4=",
      "data:image/png,rawbytes",
      "data:image/png;base64,",
      "data:image/png;base64,abc<script>",
      `data:image/png;base64,${png}\n`,
      "DATA:image/png;base64,iVBORw0KGgo=",
      "not a url",
      "ftp://example.com/a.png",
      "//evil.example.com/a.png",
      "/uploads/../secret",
      "/other/a.png",
      `https://example.com/${"a".repeat(COMMUNITY_PHOTO_LINK_MAX)}`,
      `data:image/png;base64,${"A".repeat(IMAGE_DATA_URL_MAX_CHARS)}`,
    ]) {
      assert.equal(isAllowedPhotoUrl(url), false, url.slice(0, 40));
    }
  });

  it("fits the largest image the upload route turns into a data URL", () => {
    const largest = `data:image/webp;base64,${Buffer.alloc(IMAGE_DATA_URL_MAX_BYTES, 1).toString("base64")}`;
    assert.equal(isAllowedPhotoUrl(largest), true);
  });
});

describe("活動消息 request limit", () => {
  it("stays under Vercel's 4.5MB function body limit and explains itself in Chinese", () => {
    assert.ok(EVENT_NEWS_REQUEST_MAX_BYTES < 4.5 * 1024 * 1024);
    assert.ok(EVENT_NEWS_REQUEST_MAX_BYTES > IMAGE_DATA_URL_MAX_CHARS);
    assert.match(EVENT_NEWS_TOO_LARGE_ERROR, /照片總大小/);
  });
});

describe("活動消息 routes", () => {
  it("serves the public page at /events and keeps /community as a permanent redirect", async () => {
    assert.equal(EVENT_NEWS_LABEL, "活動消息");
    assert.equal(EVENT_NEWS_HREF, "/events");
    const config = (await import("../../next.config")).default;
    const redirects = (await config.redirects?.()) ?? [];
    const legacy = redirects.find((rule) => rule.source === EVENT_NEWS_LEGACY_HREF);
    assert.equal(legacy?.destination, EVENT_NEWS_HREF);
    assert.equal(legacy?.permanent, true);
  });
});

describe("isMissingCommunityTable", () => {
  it("treats a missing table as not yet migrated", () => {
    assert.equal(isMissingCommunityTable(Object.assign(new Error("missing"), { code: "P2021" })), true);
    assert.equal(isMissingCommunityTable(new Error("other")), false);
  });
});

describe("shrinkTargetSize", () => {
  it("caps the long edge and keeps small photos as they are", () => {
    assert.deepEqual(shrinkTargetSize(4032, 3024), { width: 1920, height: 1440 });
    assert.deepEqual(shrinkTargetSize(3024, 4032), { width: 1440, height: 1920 });
    assert.deepEqual(shrinkTargetSize(800, 600), { width: 800, height: 600 });
  });
});
