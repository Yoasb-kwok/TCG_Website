import assert from "node:assert/strict";
import test from "node:test";
import { HERO_BANNERS, LATEST_LISTING_HREF, OFFICIAL_LOGO_SRC } from "./constants";
import {
  BUILTIN_HERO_ARTWORK,
  bannerIsDesignedArtwork,
  heroUsesBuiltinArtwork,
  isLegacyHomeBanner,
  splitDesignedCover,
} from "./home-hero";

test("an empty or preset image keeps the designed 151 artwork", () => {
  assert.equal(heroUsesBuiltinArtwork({ title: "其他系列", image: "" }), true);
  assert.equal(
    heroUsesBuiltinArtwork({ title: "其他系列", image: BUILTIN_HERO_ARTWORK }),
    true,
  );
});

test("the default Scarlet logo still uses the designed card composition", () => {
  assert.equal(
    heroUsesBuiltinArtwork({
      title: "Scarlet & Violet 151",
      image: "https://images.pokemontcg.io/sv3pt5/logo.png",
    }),
    true,
  );
});

test("the homepage cover is the five designed artworks, in order", () => {
  assert.deepEqual(
    HERO_BANNERS.map((banner) => banner.title),
    [
      "纏繞波導迎戰！超級路卡利歐Z ex 參戰！",
      "單卡選購/買取/寄賣",
      "新品預訂",
      "週邊產品",
      "天睿卡遊",
    ],
  );
  assert.deepEqual(
    HERO_BANNERS.map((banner) => banner.href),
    [
      LATEST_LISTING_HREF,
      "",
      LATEST_LISTING_HREF,
      "/products?game=pokemon&type=ACCESSORY",
      "",
    ],
  );
  for (const banner of HERO_BANNERS) {
    assert.equal(banner.image.startsWith("/banners/covers/"), true);
    assert.equal(banner.image === OFFICIAL_LOGO_SRC, false);
    assert.equal(banner.image.includes("official-logo"), false);
    assert.equal(bannerIsDesignedArtwork(banner.image), true);
    assert.equal(heroUsesBuiltinArtwork(banner), false);
    assert.equal(isLegacyHomeBanner(banner), false);
  }
});

test("the five covers split into a two-slide carousel and three promo tiles", () => {
  const split = splitDesignedCover(HERO_BANNERS);
  assert.ok(split);
  assert.deepEqual(
    split.slides.map((banner) => banner.image),
    ["/banners/covers/01-wave-lucario.webp", "/banners/covers/05-store.webp"],
  );
  assert.deepEqual(
    split.tiles.map((banner) => banner.image),
    [
      "/banners/covers/02-singles.webp",
      "/banners/covers/03-preorder.webp",
      "/banners/covers/04-accessories.webp",
    ],
  );
  assert.equal(splitDesignedCover(HERO_BANNERS.slice(0, 4)), null);
  assert.equal(
    splitDesignedCover([
      ...HERO_BANNERS,
      {
        id: "extra",
        title: "自訂",
        subtitle: "",
        image: "/uploads/banners/custom.png",
        href: "/products",
        gradient: "",
      },
    ]),
    null,
  );
});

test("only the previous default slides count as a legacy cover set", () => {
  assert.equal(
    isLegacyHomeBanner({
      title: "Scarlet & Violet 151",
      image: "https://images.pokemontcg.io/sv3pt5/logo.png",
    }),
    true,
  );
  assert.equal(
    isLegacyHomeBanner({ title: "店賽報名", image: "/brand/home/pikachu-151.png" }),
    true,
  );
  assert.equal(isLegacyHomeBanner({ title: "新品預訂", image: "/banners/covers/03-preorder.webp" }), false);
  assert.equal(isLegacyHomeBanner({ title: "自訂", image: "/uploads/banners/custom.png" }), false);
});

test("a merchant upload replaces the right-hand image for that slide", () => {
  assert.equal(
    heroUsesBuiltinArtwork({
      title: "Scarlet & Violet 151",
      image: "/uploads/banners/custom.png",
    }),
    false,
  );
  assert.equal(
    heroUsesBuiltinArtwork({
      title: "店賽報名",
      image: "/brand/home/pikachu-151.png",
    }),
    false,
  );
});
