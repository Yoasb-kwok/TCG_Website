import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEMO_PRODUCTS } from "./demo-products";
import { getProducts, listingVariantWhere } from "./products";
import {
  DEFAULT_STOREFRONT_FILTERS,
  applyCategoryFilters,
  catalogForRequest,
  classifyRouterFilterEcho,
  filtersFromSearchParams,
  productFiltersFromSearchParams,
  recordToURLSearchParams,
  sameQueryString,
  searchParamsWithFilters,
  isInStockFilterHidden,
  STOREFRONT_MAX_PRICE,
  STOREFRONT_SORT_OPTIONS,
  storefrontMinPrice,
  visibleStorefrontSortOptions,
  storefrontProductsHref,
  storefrontRequestParams,
} from "./storefront-query";
import type { FilterState } from "./storefront-query";
import type { ProductsResponse } from "./types";

function requestFor(query: string, filters?: FilterState, page = 1) {
  const url = new URLSearchParams(query);
  return storefrontRequestParams(url, filters ?? filtersFromSearchParams(url), page);
}

describe("storefront sort and stock controls", () => {
  it("keeps every sort choice and 有現貨 until an admin turns that row off", () => {
    assert.deepEqual(
      visibleStorefrontSortOptions(undefined).map((option) => option.label),
      STOREFRONT_SORT_OPTIONS.map((option) => option.label),
    );
    assert.equal(isInStockFilterHidden(undefined), false);
    assert.equal(isInStockFilterHidden([{ value: "inStock", active: true }]), false);

    const hidden = visibleStorefrontSortOptions([{ value: "priceDesc", active: false }]);
    assert.equal(
      hidden.some((option) => option.value === "priceDesc"),
      false,
    );
    assert.deepEqual(
      hidden.map((option) => option.value),
      ["newest", "setCode", "rarityTier", "priceAsc"],
    );
    assert.equal(isInStockFilterHidden([{ value: "inStock", active: false }]), true);
  });
});

describe("storefront catalog query", () => {
  it("builds the same request from a page searchParams record and a URL", () => {
    const record = recordToURLSearchParams({ type: "SEALED_BOX", language: "zh-HK" });
    const fromRecord = storefrontRequestParams(record, filtersFromSearchParams(record), 1);
    const fromUrl = requestFor("language=zh-HK&type=SEALED_BOX");
    assert.equal(fromRecord.toString(), fromUrl.toString());
    assert.equal(productFiltersFromSearchParams(fromRecord).type, "SEALED_BOX");
    assert.equal(productFiltersFromSearchParams(fromRecord).language, "zh-HK");
    assert.equal(productFiltersFromSearchParams(fromRecord).minPrice, 1);
  });

  it("keeps a category set code from the product menu on the catalog request", () => {
    const params = requestFor("game=pokemon&setCode=M6a");
    assert.deepEqual(productFiltersFromSearchParams(params).setCodes, ["M6a"]);
  });

  it("lets the in-page type replace a category still sitting in the URL", () => {
    const params = requestFor("type=SINGLE", {
      ...DEFAULT_STOREFRONT_FILTERS,
      types: ["ACCESSORY"],
    });
    assert.equal(productFiltersFromSearchParams(params).type, "ACCESSORY");
    assert.deepEqual(params.getAll("type"), ["ACCESSORY"]);
  });

  it("drops a URL category when the panel selection is cleared", () => {
    const params = requestFor("type=SEALED_BOX&language=zh-HK", DEFAULT_STOREFRONT_FILTERS);
    assert.equal(params.has("type"), false);
    assert.equal(params.has("language"), false);
    assert.equal(params.get("minPrice"), "1");
  });

  it("keeps unpriced and out-of-stock singles on a singles listing", () => {
    const params = requestFor("type=SINGLE&setCode=M1L");
    assert.equal(params.has("minPrice"), false);
    assert.equal(params.has("inStock"), false);
    assert.equal(storefrontMinPrice(filtersFromSearchParams(new URLSearchParams("type=SINGLE&setCode=M1L"))), undefined);
    const parsed = productFiltersFromSearchParams(params);
    assert.equal(parsed.minPrice, undefined);
    assert.equal(parsed.inStock, false);
    assert.equal(parsed.type, "SINGLE");
    assert.deepEqual(parsed.setCodes, ["M1L"]);
    assert.equal(listingVariantWhere(parsed), undefined);
    assert.deepEqual(listingVariantWhere({ minPrice: 1 }), { price: { gte: 1 } });

    const stocked = requestFor("type=SINGLE&setCode=M1L", {
      ...DEFAULT_STOREFRONT_FILTERS,
      types: ["SINGLE"],
      setCodes: ["M1L"],
      inStock: true,
    });
    assert.equal(stocked.get("inStock"), "true");
    assert.equal(stocked.has("minPrice"), false);
    assert.deepEqual(listingVariantWhere(productFiltersFromSearchParams(stocked)), { stock: { gt: 0 } });
  });

  it("still applies a price floor the visitor raises on a singles listing", () => {
    const params = requestFor("type=SINGLE&setCode=M1L", {
      ...DEFAULT_STOREFRONT_FILTERS,
      types: ["SINGLE"],
      setCodes: ["M1L"],
      priceRange: [10, STOREFRONT_MAX_PRICE],
    });
    assert.equal(params.get("minPrice"), "10");
    assert.equal(productFiltersFromSearchParams(params).minPrice, 10);
  });

  it("still hides a zero price outside a singles-only listing", () => {
    assert.equal(requestFor("type=FOOD_BEVERAGE").get("minPrice"), "1");
    assert.equal(requestFor("type=SEALED_BOX").get("minPrice"), "1");
    assert.equal(requestFor("").get("minPrice"), "1");
    const mixed = requestFor("", {
      ...DEFAULT_STOREFRONT_FILTERS,
      types: ["SINGLE", "FOOD_BEVERAGE"],
    });
    assert.equal(mixed.get("minPrice"), "1");
    assert.equal(storefrontMinPrice({ ...DEFAULT_STOREFRONT_FILTERS, types: ["FOOD_BEVERAGE"] }), 1);
  });

  it("rewrites the address bar when a category checkbox is cleared", () => {
    const current = new URLSearchParams("game=pokemon&type=SEALED_BOX");
    const cleared = searchParamsWithFilters(current, {
      ...DEFAULT_STOREFRONT_FILTERS,
      sort: "priceDesc",
    });
    assert.equal(cleared.toString(), "game=pokemon");
    const picked = searchParamsWithFilters(cleared, {
      ...DEFAULT_STOREFRONT_FILTERS,
      types: ["SINGLE"],
      setCodes: ["M6aF"],
    });
    assert.equal(picked.get("game"), "pokemon");
    assert.equal(picked.get("type"), "SINGLE");
    assert.equal(picked.get("setCode"), "M6aF");
  });

  it("keeps every checked type, language, and attribute on the catalog request", () => {
    const params = requestFor("", {
      ...DEFAULT_STOREFRONT_FILTERS,
      types: ["SINGLE", "GIFT_BOX"],
      languages: ["zh-HK", "en"],
      pokemonTypes: ["Fire", "Darkness"],
    });
    const parsed = productFiltersFromSearchParams(params);
    assert.deepEqual(parsed.types, ["SINGLE", "GIFT_BOX"]);
    assert.deepEqual(parsed.languages, ["zh-HK", "en"]);
    assert.deepEqual(parsed.pokemonTypes, ["Fire", "Darkness"]);
  });

  it("trims search text and omits a blank search", () => {
    const params = requestFor("search=%20%20charizard%20ex%20");
    assert.equal(params.get("search"), "charizard ex");
    const blank = requestFor("search=%20%20");
    assert.equal(blank.has("search"), false);
  });

  it("does not paint a catalog that was loaded for a different query", () => {
    const sealed = requestFor("type=SEALED_BOX").toString();
    const singles = requestFor("type=SINGLE").toString();
    const loaded = {
      key: sealed,
      data: { products: [{ slug: "sv151-etb" }] } as unknown as ProductsResponse,
    };
    assert.equal(catalogForRequest(loaded, sealed)?.products[0]?.slug, "sv151-etb");
    assert.equal(catalogForRequest(loaded, singles), null);
    assert.equal(catalogForRequest(null, singles), null);
  });

  it("returns every demo single when the singles listing has no price floor", async () => {
    const params = requestFor("type=SINGLE");
    const filters = productFiltersFromSearchParams(params);
    assert.equal(filters.minPrice, undefined);
    const data = await getProducts(filters);
    const singles = DEMO_PRODUCTS.filter((product) => product.type === "SINGLE");
    assert.equal(data.total, singles.length);
    assert.deepEqual(
      data.products.map((product) => product.slug).sort(),
      singles.map((product) => product.slug).sort(),
    );
  });

  it("returns only the sealed box for the sealed browse URL", async () => {
    const params = requestFor("type=SEALED_BOX");
    const data = await getProducts(productFiltersFromSearchParams(params));
    assert.deepEqual(
      data.products.map((product) => product.slug),
      ["sv151-etb"],
    );
  });

  it("returns only the English single for the language browse URL", async () => {
    const params = requestFor("language=en");
    const data = await getProducts(productFiltersFromSearchParams(params));
    assert.deepEqual(
      data.products.map((product) => product.slug),
      ["umbreon-vmax-evolving"],
    );
  });

  it("returns singles and booster packs together when both formats are checked", async () => {
    const params = requestFor("", {
      ...DEFAULT_STOREFRONT_FILTERS,
      types: ["SINGLE", "BOOSTER_PACK"],
    });
    const data = await getProducts(productFiltersFromSearchParams(params));
    assert.deepEqual(
      data.products.map((product) => product.slug).sort(),
      ["charizard-ex-151", "mew-ex-151", "pikachu-151", "sv151-booster", "umbreon-vmax-evolving"],
    );
  });

  it("writes 有現貨 into the shareable URL and reads it back", () => {
    const current = new URLSearchParams("game=pokemon&type=SINGLE");
    const checked = searchParamsWithFilters(current, {
      ...DEFAULT_STOREFRONT_FILTERS,
      types: ["SINGLE"],
      setCodes: ["M2F"],
      inStock: true,
    });
    assert.equal(checked.get("game"), "pokemon");
    assert.equal(checked.get("type"), "SINGLE");
    assert.equal(checked.get("setCode"), "M2F");
    assert.equal(checked.get("inStock"), "true");
    assert.equal(checked.has("page"), false);

    const parsed = filtersFromSearchParams(checked);
    assert.equal(parsed.inStock, true);
    assert.deepEqual(parsed.setCodes, ["M2F"]);
    const request = storefrontRequestParams(checked, parsed, 1);
    assert.equal(request.get("inStock"), "true");

    const cleared = searchParamsWithFilters(checked, {
      ...DEFAULT_STOREFRONT_FILTERS,
      types: ["SINGLE"],
      inStock: false,
    });
    assert.equal(cleared.has("inStock"), false);
    assert.equal(cleared.has("setCode"), false);
    assert.equal(cleared.get("type"), "SINGLE");
    assert.equal(filtersFromSearchParams(cleared).inStock, false);
    assert.equal(storefrontProductsHref(cleared.toString()), `/products?${cleared.toString()}`);
    assert.equal(storefrontProductsHref(""), "/products");
  });

  it("keeps a checked 有現貨 when a category link replaces the other filters", () => {
    const kept = applyCategoryFilters(
      { ...DEFAULT_STOREFRONT_FILTERS, inStock: true, sort: "priceAsc" },
      new URLSearchParams("game=pokemon&type=SEALED_BOX"),
    );
    assert.equal(kept.inStock, true);
    assert.equal(kept.sort, "priceAsc");
    assert.deepEqual(kept.types, ["SEALED_BOX"]);
  });

  it("ignores a stale router echo after a fast uncheck and recheck", () => {
    const base = "game=pokemon&type=SINGLE";
    const checked = searchParamsWithFilters(base, {
      ...DEFAULT_STOREFRONT_FILTERS,
      types: ["SINGLE"],
      setCodes: ["M2F"],
    }).toString();
    const rechecked = searchParamsWithFilters(checked, {
      ...DEFAULT_STOREFRONT_FILTERS,
      types: ["SINGLE"],
      setCodes: ["M2F"],
      inStock: true,
    }).toString();
    const sync = {
      latestQuery: rechecked,
      baseQuery: base,
      confirmed: false,
      publishedQueries: [checked, rechecked],
    };
    assert.equal(classifyRouterFilterEcho(sync, base), "ignore-stale");
    assert.equal(classifyRouterFilterEcho(sync, checked), "ignore-stale");
    assert.equal(classifyRouterFilterEcho(sync, rechecked), "caught-up");
    assert.equal(
      classifyRouterFilterEcho({ ...sync, confirmed: true }, "game=pokemon&type=SEALED_BOX"),
      "external",
    );
    assert.equal(
      classifyRouterFilterEcho({ ...sync, confirmed: true }, base),
      "external",
    );
    assert.equal(sameQueryString(rechecked, new URLSearchParams(rechecked).toString()), true);
  });

  it("keeps 其他系列 under 單卡 from also returning sealed products", async () => {
    const params = requestFor("", {
      ...DEFAULT_STOREFRONT_FILTERS,
      types: ["SINGLE"],
      setCodes: ["OTHER"],
    });
    const data = await getProducts(productFiltersFromSearchParams(params));
    assert.deepEqual(
      data.products.map((product) => product.type),
      ["SINGLE", "SINGLE", "SINGLE", "SINGLE"],
    );
  });
});
