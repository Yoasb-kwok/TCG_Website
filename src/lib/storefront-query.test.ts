import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getProducts } from "./products";
import {
  DEFAULT_STOREFRONT_FILTERS,
  catalogForRequest,
  filtersFromSearchParams,
  productFiltersFromSearchParams,
  recordToURLSearchParams,
  searchParamsWithFilters,
  storefrontRequestParams,
} from "./storefront-query";
import type { FilterState } from "./storefront-query";
import type { ProductsResponse } from "./types";

function requestFor(query: string, filters?: FilterState, page = 1) {
  const url = new URLSearchParams(query);
  return storefrontRequestParams(url, filters ?? filtersFromSearchParams(url), page);
}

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
