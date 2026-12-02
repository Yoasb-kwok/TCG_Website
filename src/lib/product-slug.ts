export function slugifyProduct(name: string, suffix: string): string {
  return `${name}-${suffix}`
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/gi, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 80);
}

/**
 * Next.js passes page `params` through encodeURIComponent, while
 * generateMetadata reads the decoded path param. A slug with Chinese
 * characters therefore 404s on the page even though the document title
 * resolves. Decode at most twice; leave an already-decoded slug unchanged.
 */
export function decodeProductSlug(slug: string): string {
  let current = slug.trim();
  for (let i = 0; i < 2; i += 1) {
    if (!/%[0-9A-Fa-f]{2}/.test(current)) return current;
    try {
      const next = decodeURIComponent(current);
      if (next === current) return current;
      current = next;
    } catch {
      return current;
    }
  }
  return current;
}

/** Decoded form first, then the raw param when it differs. */
export function productSlugCandidates(slug: string): string[] {
  const decoded = decodeProductSlug(slug);
  if (!decoded) return [];
  return decoded === slug ? [decoded] : [decoded, slug];
}
