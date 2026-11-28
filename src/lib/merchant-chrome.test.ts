import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { MERCHANT_SHELL_CLASS, MERCHANT_WALLPAPER_CLASS } from "./merchant-chrome";

describe("merchant admin chrome", () => {
  it("reuses the POS Soft field and cloud-crane wallpaper", () => {
    assert.match(MERCHANT_SHELL_CLASS, /\bpos-soft\b/);
    assert.match(MERCHANT_SHELL_CLASS, /\bmerchant-canvas\b/);
    assert.equal(MERCHANT_WALLPAPER_CLASS, "pos-wallpaper");
  });

  it("is the shell for every merchant admin page", () => {
    const layout = readFileSync(new URL("../app/admin/(panel)/layout.tsx", import.meta.url), "utf8");
    assert.match(layout, /MERCHANT_SHELL_CLASS/);
    assert.match(layout, /MERCHANT_WALLPAPER_CLASS/);
    assert.match(layout, /aria-hidden/);
  });

  it("keeps the POS wallpaper asset and leaves dark utilities off the cream field", () => {
    const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
    assert.match(
      css,
      /\.pos-wallpaper\s*\{[^}]*url\("\/brand\/pos\/sparse-cloud-crane-wallpaper\.jpg"\)/s,
    );
    assert.match(
      css,
      /@custom-variant dark \(&:is\(\.dark \*\):not\(:is\(\.merchant-canvas, \.merchant-canvas \*\)\)\)/,
    );
    assert.match(css, /\.merchant-canvas\s*\{[^}]*--destructive:/s);
  });
});
