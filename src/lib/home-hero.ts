/** Right-hand art that stays with the Scarlet & Violet 151 copy until a merchant replaces it. */
export const BUILTIN_HERO_ARTWORK = "preset:sv151";

/** Designed cover art shipped in the repo. These files already contain their type. */
export const DESIGNED_COVER_PREFIX = "/banners/covers/";

const LEGACY_SET_LOGO = "images.pokemontcg.io/sv3pt5";

/** Previous default slides. A database that only has these should show the shipped covers. */
const LEGACY_COVER_IMAGES = ["/brand/home/pikachu-151.png"];

export function heroUsesBuiltinArtwork(slide: { title: string; image: string }): boolean {
  const image = slide.image.trim();
  if (!image || image === BUILTIN_HERO_ARTWORK) return true;
  return (
    image.includes(LEGACY_SET_LOGO) &&
    /scarlet/i.test(slide.title) &&
    slide.title.includes("151")
  );
}

export function bannerIsDesignedArtwork(image: string): boolean {
  return image.trim().startsWith(DESIGNED_COVER_PREFIX);
}

export function isLegacyHomeBanner(slide: { title: string; image: string }): boolean {
  if (heroUsesBuiltinArtwork(slide)) return true;
  const image = slide.image.trim();
  return LEGACY_COVER_IMAGES.some((legacy) => image === legacy);
}
