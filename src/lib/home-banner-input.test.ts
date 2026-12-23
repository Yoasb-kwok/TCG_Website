import assert from "node:assert/strict";
import test from "node:test";
import { isSafeBannerHref, isSafeBannerImage, parseHomeBannersInput } from "./home-banner-input";

const hero = { title: "主圖", subtitle: "", image: "/banners/covers/01-wave-lucario.webp", href: "/products", slot: "hero", showOverlay: false, active: true };

test("banner links allow site paths and http(s) only", () => {
  for (const href of ["", "/products?listing=latest", "/about", "https://example.com/a?b=1", "http://example.com"]) {
    assert.equal(isSafeBannerHref(href), true, href);
  }
  for (const href of ["javascript:alert(1)", " JavaScript:alert(1)", "//evil.com", "/\\evil.com", "data:text/html,hi", "mailto:a@b.c", "products", "/a b"]) {
    assert.equal(isSafeBannerHref(href), false, href);
  }
});

test("banner images allow site files, http(s) and raster upload data URLs", () => {
  assert.equal(isSafeBannerImage("/uploads/banners/a.webp"), true);
  assert.equal(isSafeBannerImage("https://cdn.example.com/a.png"), true);
  assert.equal(isSafeBannerImage("data:image/png;base64,iVBORw0KGgo="), true);
  assert.equal(isSafeBannerImage("data:image/svg+xml;base64,PHN2Zz4="), false);
  assert.equal(isSafeBannerImage("javascript:alert(1)"), false);
  assert.equal(isSafeBannerImage("preset:sv151"), false);
  assert.equal(isSafeBannerImage(""), false);
});

test("parse orders carousel slides first, then tiles top to bottom", () => {
  const result = parseHomeBannersInput([
    { ...hero, slot: "tile_3", image: "/c.png" },
    { ...hero, title: "A" },
    { ...hero, slot: "tile_1", image: "/a.png" },
    { ...hero, title: "B", image: "data:image/webp;base64,UklGRg==" },
  ]);
  assert.ok(result.ok);
  assert.deepEqual(
    result.banners.map((banner) => `${banner.slot}:${banner.title}:${banner.image}`),
    ["hero:A:/banners/covers/01-wave-lucario.webp", "hero:B:data:image/webp;base64,UklGRg==", "tile_1:主圖:/a.png", "tile_3:主圖:/c.png"],
  );
});

test("parse rejects unsafe or incomplete rows", () => {
  const cases: [unknown, RegExp][] = [
    [undefined, /缺少/],
    [[{ ...hero, href: "javascript:alert(1)" }], /點擊後前往/],
    [[{ ...hero, image: "" }], /圖片/],
    [[{ ...hero, image: "data:image/svg+xml;base64,PHN2Zz4=" }], /圖片網址/],
    [[{ ...hero, showOverlay: true, title: "  " }], /標題/],
    [[{ ...hero, slot: "tile_1" }], /左側主輪播最少/],
    [[hero, { ...hero, slot: "tile_2" }, { ...hero, slot: "tile_2" }], /右 2/],
    [[{ ...hero, slot: "sidebar" }], /位置無效/],
  ];
  for (const [input, message] of cases) {
    const result = parseHomeBannersInput(input);
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.error, message);
  }
});

test("a clean image without overlay may leave the title empty", () => {
  const result = parseHomeBannersInput([{ ...hero, title: "", href: "" }]);
  assert.ok(result.ok);
  assert.equal(result.banners[0].href, "");
  assert.equal(result.banners[0].showOverlay, false);
});
