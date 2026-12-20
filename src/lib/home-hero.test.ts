import assert from "node:assert/strict";
import test from "node:test";
import { HERO_BANNERS, LATEST_LISTING_HREF, OFFICIAL_LOGO_SRC } from "./constants";
import {
  BUILTIN_HERO_ARTWORK,
  bannerIsDesignedArtwork,
  bannerLayoutFromRow,
  decodeBannerLayout,
  defaultHomeBanners,
  encodeBannerLayout,
  heroUsesBuiltinArtwork,
  inferBannerLayout,
  isLegacyHomeBanner,
  resolveHeroLayout,
  type HomeBannerItem,
} from "./home-hero";

function custom(id: string, overrides: Partial<HomeBannerItem> = {}): HomeBannerItem {
  return {
    id,
    title: `自訂 ${id}`,
    subtitle: "",
    image: `/uploads/banners/${id}.png`,
    href: "/products",
    slot: "hero",
    showOverlay: true,
    active: true,
    ...overrides,
  };
}

function images(list: readonly (HomeBannerItem | null)[]): (string | null)[] {
  return list.map((item) => item?.image ?? null);
}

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

test("the five covers split into a two-slide carousel and three promo tiles, with no overlay", () => {
  const layout = resolveHeroLayout(defaultHomeBanners());
  assert.deepEqual(images(layout.slides), [
    "/banners/covers/01-wave-lucario.webp",
    "/banners/covers/05-store.webp",
  ]);
  assert.deepEqual(images(layout.tiles), [
    "/banners/covers/02-singles.webp",
    "/banners/covers/03-preorder.webp",
    "/banners/covers/04-accessories.webp",
  ]);
  for (const item of [...layout.slides, ...layout.tiles]) assert.equal(item?.showOverlay, false);
});

test("production rows saved before slots keep the same split cover", () => {
  const rows = HERO_BANNERS.map((banner, index) => ({
    id: `row-${index}`,
    title: banner.title,
    subtitle: banner.subtitle,
    image: banner.image,
    href: banner.href,
    ...bannerLayoutFromRow({ imageUrl: banner.image, gradient: "" }),
    active: true,
  }));
  const layout = resolveHeroLayout(rows);
  assert.deepEqual(images(layout.slides), [
    "/banners/covers/01-wave-lucario.webp",
    "/banners/covers/05-store.webp",
  ]);
  assert.deepEqual(images(layout.tiles), [
    "/banners/covers/02-singles.webp",
    "/banners/covers/03-preorder.webp",
    "/banners/covers/04-accessories.webp",
  ]);
  assert.equal(rows.every((row) => row.showOverlay === false), true);
});

test("an uploaded slide joins the carousel and never drops the right tiles", () => {
  const layout = resolveHeroLayout([...defaultHomeBanners(), custom("extra")]);
  assert.deepEqual(images(layout.slides), [
    "/banners/covers/01-wave-lucario.webp",
    "/banners/covers/05-store.webp",
    "/uploads/banners/extra.png",
  ]);
  assert.equal(layout.tiles.every(Boolean), true);
  assert.equal(layout.slides[2]?.showOverlay, true);
});

test("a replaced tile keeps its position; a missing tile falls back to its cover", () => {
  const layout = resolveHeroLayout([
    custom("hero-a"),
    custom("right-2", { slot: "tile_2", href: "https://example.com/promo" }),
  ]);
  assert.deepEqual(images(layout.slides), ["/uploads/banners/hero-a.png"]);
  assert.deepEqual(images(layout.tiles), [
    "/banners/covers/02-singles.webp",
    "/uploads/banners/right-2.png",
    "/banners/covers/04-accessories.webp",
  ]);
});

test("a disabled tile is hidden and disabled slides leave the carousel", () => {
  const layout = resolveHeroLayout([
    custom("on"),
    custom("off", { active: false }),
    custom("t1", { slot: "tile_1", active: false }),
  ]);
  assert.deepEqual(images(layout.slides), ["/uploads/banners/on.png"]);
  assert.equal(layout.tiles[0], null);
  assert.equal(layout.tiles.length, 3);
});

test("an empty carousel falls back to the shipped slides", () => {
  const layout = resolveHeroLayout([custom("off", { active: false })]);
  assert.deepEqual(images(layout.slides), [
    "/banners/covers/01-wave-lucario.webp",
    "/banners/covers/05-store.webp",
  ]);
});

test("slot layout round-trips through the gradient column", () => {
  const encoded = encodeBannerLayout({ slot: "tile_3", showOverlay: true });
  assert.deepEqual(decodeBannerLayout(encoded), { slot: "tile_3", showOverlay: true });
  assert.deepEqual(bannerLayoutFromRow({ imageUrl: "/x.png", gradient: encoded }), {
    slot: "tile_3",
    showOverlay: true,
  });
  assert.equal(decodeBannerLayout(""), null);
  assert.equal(decodeBannerLayout("from-pink-500 to-violet-500"), null);
  assert.equal(decodeBannerLayout('{"slot":"tile_9"}'), null);
  assert.equal(decodeBannerLayout("{broken"), null);
});

test("legacy rows infer their slot from the image", () => {
  assert.deepEqual(inferBannerLayout("/banners/covers/03-preorder.webp"), { slot: "tile_2", showOverlay: false });
  assert.deepEqual(inferBannerLayout("/banners/covers/05-store.webp"), { slot: "hero", showOverlay: false });
  assert.deepEqual(inferBannerLayout("data:image/png;base64,AAAA"), { slot: "hero", showOverlay: true });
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
