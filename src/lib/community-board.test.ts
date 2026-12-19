import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isMissingCommunityTable, parseCommunityDraft } from "./community-board";
import { EVENT_NEWS_HREF, EVENT_NEWS_LABEL, EVENT_NEWS_LEGACY_HREF } from "./event-news";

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

  it("allows an empty caption when there is a photo", () => {
    const ok = parseCommunityDraft({ caption: "   ", photoUrls: ["/uploads/community/a.png"] });
    assert.deepEqual(ok, { ok: true, caption: "", photoUrls: ["/uploads/community/a.png"] });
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
