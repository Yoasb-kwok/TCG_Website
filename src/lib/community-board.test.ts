import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isMissingCommunityTable, parseCommunityDraft } from "./community-board";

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
  });

  it("allows an empty caption when there is a photo", () => {
    const ok = parseCommunityDraft({ caption: "   ", photoUrls: ["/uploads/community/a.png"] });
    assert.deepEqual(ok, { ok: true, caption: "", photoUrls: ["/uploads/community/a.png"] });
  });
});

describe("isMissingCommunityTable", () => {
  it("treats a missing table as not yet migrated", () => {
    assert.equal(isMissingCommunityTable(Object.assign(new Error("missing"), { code: "P2021" })), true);
    assert.equal(isMissingCommunityTable(new Error("other")), false);
  });
});
