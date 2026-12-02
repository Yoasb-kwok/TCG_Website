import assert from "node:assert/strict";
import test from "node:test";
import { recycleFlagIds } from "./recycle-flag";

test("recycle flags read only a product id list", () => {
  assert.deepEqual(recycleFlagIds({ productIds: ["a", "a", "", 1, "b"] }), ["a", "b"]);
  assert.deepEqual(recycleFlagIds({ title: "店賽" }), []);
  assert.deepEqual(recycleFlagIds(null), []);
});
