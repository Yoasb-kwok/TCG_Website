import assert from "node:assert/strict";
import test from "node:test";
import { displayBrandName, sanitizeBrandLogo } from "./site-brand";

test("blank company name stays TCGHK", () => {
  assert.equal(displayBrandName(""), "TCGHK");
  assert.equal(displayBrandName("  訓練家  "), "訓練家");
});

test("logo urls stay on http, site paths, or image data urls", () => {
  assert.equal(sanitizeBrandLogo(""), "");
  assert.equal(sanitizeBrandLogo("/uploads/brand/mark.png"), "/uploads/brand/mark.png");
  assert.equal(sanitizeBrandLogo("https://example.com/logo.png"), "https://example.com/logo.png");
  assert.equal(sanitizeBrandLogo("javascript:alert(1)"), "");
  assert.equal(sanitizeBrandLogo("data:text/html,hi"), "");
  assert.equal(sanitizeBrandLogo("data:image/png;base64,aaaa"), "data:image/png;base64,aaaa");
});
