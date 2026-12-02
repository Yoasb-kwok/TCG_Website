import assert from "node:assert/strict";
import test from "node:test";
import { decodeProductSlug, productSlugCandidates, slugifyProduct } from "./product-slug";

const LIVE_SLUG = "m2f-103-080-神聖護符-sr-2297975640739";
const LIVE_ENCODED = "m2f-103-080-%E7%A5%9E%E8%81%96%E8%AD%B7%E7%AC%A6-sr-2297975640739";

test("page params encode the live 神聖護符 slug that metadata already resolved", () => {
  assert.equal(encodeURIComponent(LIVE_SLUG), LIVE_ENCODED);
  assert.equal(decodeProductSlug(LIVE_ENCODED), LIVE_SLUG);
  assert.deepEqual(productSlugCandidates(LIVE_ENCODED), [LIVE_SLUG, LIVE_ENCODED]);
});

test("an already decoded slug is not changed", () => {
  assert.equal(decodeProductSlug(LIVE_SLUG), LIVE_SLUG);
  assert.deepEqual(productSlugCandidates("charizard-ex-151"), ["charizard-ex-151"]);
  assert.equal(decodeProductSlug("%"), "%");
});

test("slugify still lowercases and keeps the case the store already saved", () => {
  assert.equal(
    slugifyProduct("M2F 103/080 神聖護符 SR", "2297975640739"),
    LIVE_SLUG,
  );
});
