import assert from "node:assert/strict";
import test from "node:test";
import { readNeedsBuyback } from "./needs-buyback";

test("needsBuyback accepts only a real boolean", () => {
  assert.equal(readNeedsBuyback(undefined), "omit");
  assert.equal(readNeedsBuyback(null), false);
  assert.equal(readNeedsBuyback(""), false);
  assert.equal(readNeedsBuyback(true), true);
  assert.equal(readNeedsBuyback(false), false);
  assert.equal(readNeedsBuyback("true"), "invalid");
  assert.equal(readNeedsBuyback(1), "invalid");
});
