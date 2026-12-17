import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEMO_PRODUCTS } from "./demo-products";
import { getProducts } from "./products";
import {
  BLANK_RARITY_LABEL,
  BLANK_SERIES_LABEL,
  blankRarityCount,
  groupStorefrontSingles,
  isSinglesListing,
  mapCatalogSeriesNames,
  moonRoadHeading,
  singleGroupKey,
  sortSinglesForStorefront,
  type SingleGroupProduct,
} from "./single-groups";

function card(
  partial: Partial<SingleGroupProduct> & Pick<SingleGroupProduct, "id">,
): SingleGroupProduct {
  return {
    name: partial.id,
    variants: [{ price: 10 }],
    ...partial,
  };
}

function groupKeys(products: readonly SingleGroupProduct[]): string[] {
  const keys: string[] = [];
  let previous = "";
  for (const product of products) {
    const key = singleGroupKey(product);
    if (key === previous) continue;
    keys.push(key);
    previous = key;
  }
  return keys;
}

/** 跨頁時，區段只會在頁面交界延續，不會在其他系列之後再次出現。 */
function keysAcrossPages(products: readonly SingleGroupProduct[], pageSize: number): string[] {
  const keys: string[] = [];
  let previous = "";
  for (let start = 0; start < products.length; start += pageSize) {
    for (const product of products.slice(start, start + pageSize)) {
      const key = singleGroupKey(product);
      if (key === previous) continue;
      keys.push(key);
      previous = key;
    }
  }
  return keys;
}

describe("Moon Road headings", () => {
  it("builds set code, set name, and rarity", () => {
    assert.equal(moonRoadHeading("M6a", "30th CELEBRATION", "FUR"), "M6a | 30th CELEBRATION · FUR");
    assert.equal(moonRoadHeading("M6a", "30th CELEBRATION", "SAR"), "M6a | 30th CELEBRATION · SAR");
  });

  it("keeps stored series codes, including M6aF and M6a-FP", () => {
    const names = mapCatalogSeriesNames(
      ["M6a", "M6aF", "M6a-FP", "M6a-FPK"],
      [
        { code: "M6a", nameZhTw: "30th CELEBRATION" },
        { code: "M6aF", nameZhTw: "30th CELEBRATION 閃" },
        { code: "M6a-FP", nameEn: "30th Promo" },
      ],
    );
    assert.equal(names.M6a, "30th CELEBRATION");
    assert.equal(names.M6aF, "30th CELEBRATION 閃");
    assert.equal(names["M6a-FP"], "30th Promo");
    assert.equal(names["M6a-FPK"], undefined);
    assert.equal(
      moonRoadHeading("M6a-FP", names["M6a-FP"] ?? "", "SAR"),
      "M6a-FP | 30th Promo · SAR",
    );
    assert.equal(moonRoadHeading("M6a", names.M6a, "FUR").startsWith("M6a |"), true);
    assert.equal(moonRoadHeading("M6a", names.M6a, "FUR").includes("M6aF"), false);
  });

  it("matches a catalog name by the full code only", () => {
    const names = mapCatalogSeriesNames(["m6a"], [{ code: "M6a", nameZhTw: "30th CELEBRATION" }]);
    assert.equal(names.m6a, "30th CELEBRATION");
    assert.deepEqual(
      mapCatalogSeriesNames(["M6a"], [{ code: "M6aF", nameZhTw: "閃" }]),
      {},
    );
  });

  it("does not invent a rarity or series when the stored fields are blank", () => {
    const product = card({
      id: "blank",
      name: "超夢ex SAR",
      setCode: "M6aF",
      rarity: "SAR",
      rarityTier: "SAR",
      storedSetCode: "  ",
      storedRarity: "",
      storedRarityTier: null,
      cardSet: "30th CELEBRATION",
      variants: [{ price: 300 }],
    });
    assert.equal(blankRarityCount([product]), 1);
    const [group] = groupStorefrontSingles([product], { M6a: "30th CELEBRATION" });
    assert.equal(group.heading, `${BLANK_SERIES_LABEL} | 30th CELEBRATION · ${BLANK_RARITY_LABEL}`);
  });

  it("uses the stored rarity tier, then the stored rarity text", () => {
    const tier = card({
      id: "tier",
      setCode: "M6a",
      cardSet: "30th CELEBRATION",
      rarity: "特別插畫",
      rarityTier: "SAR",
    });
    const text = card({
      id: "text",
      setCode: "M6a",
      cardSet: "30th CELEBRATION",
      rarity: "Secret Rare",
      rarityTier: " ",
    });
    assert.equal(groupStorefrontSingles([tier])[0]?.heading, "M6a | 30th CELEBRATION · SAR");
    assert.equal(groupStorefrontSingles([text])[0]?.heading, "M6a | 30th CELEBRATION · Secret Rare");
  });

  it("omits an empty set name instead of leaving a blank pipe", () => {
    const product = card({ id: "code-only", setCode: "M6a", rarityTier: "UR", cardSet: "M6a" });
    assert.equal(groupStorefrontSingles([product])[0]?.heading, "M6a · UR");
  });
});

describe("Moon Road grouping order", () => {
  const cards: SingleGroupProduct[] = [
    card({
      id: "foil",
      name: "皮卡丘",
      setCode: "M6a",
      cardSet: "30th CELEBRATION",
      cardNumber: "125/103",
      rarityTier: "SAR",
      setSortIndex: 2,
      raritySortIndex: 1,
      variants: [{ price: 200 }],
    }),
    card({
      id: "normal",
      name: "呆火鱷",
      setCode: "M6a",
      cardSet: "30th CELEBRATION",
      cardNumber: "124/103",
      rarityTier: "SAR",
      setSortIndex: 8,
      raritySortIndex: 4,
      variants: [{ price: 80 }],
    }),
    card({
      id: "fur",
      name: "超夢ex",
      setCode: "M6a",
      cardSet: "30th CELEBRATION",
      cardNumber: "134/103",
      rarityTier: "FUR",
      setSortIndex: 2,
      raritySortIndex: 0,
      variants: [{ price: 1 }],
    }),
    card({
      id: "promo",
      name: "Promo",
      setCode: "M6a-FP",
      cardSet: "30th Promo",
      cardNumber: "001/020",
      rarityTier: "SAR",
      setSortIndex: 3,
      raritySortIndex: 1,
      variants: [{ price: 10 }],
    }),
    card({
      id: "blank-rarity",
      name: "未標",
      setCode: "M6a",
      cardSet: "30th CELEBRATION",
      cardNumber: "010/103",
      rarity: null,
      rarityTier: null,
      setSortIndex: 2,
      raritySortIndex: 0,
      variants: [{ price: 5 }],
    }),
  ];

  it("groups by series then rarity, and keeps foil in the same group", () => {
    const ordered = sortSinglesForStorefront(cards, "newest");
    assert.deepEqual(
      ordered.map((item) => item.id),
      ["fur", "normal", "foil", "blank-rarity", "promo"],
    );
    const groups = groupStorefrontSingles(ordered, { M6a: "30th CELEBRATION" });
    assert.deepEqual(
      groups.map((group) => group.heading),
      [
        "M6a | 30th CELEBRATION · FUR",
        "M6a | 30th CELEBRATION · SAR",
        `M6a | 30th CELEBRATION · ${BLANK_RARITY_LABEL}`,
        "M6a-FP | 30th Promo · SAR",
      ],
    );
    assert.deepEqual(
      groups[1]?.products.map((item) => item.id),
      ["normal", "foil"],
    );
    assert.equal(blankRarityCount(ordered), 1);
  });

  it("applies price sort inside the rarity group without splitting the group across pages", () => {
    const ordered = sortSinglesForStorefront(cards, "priceAsc");
    assert.deepEqual(
      ordered.map((item) => item.id),
      ["fur", "normal", "foil", "blank-rarity", "promo"],
    );
    const pageSize = 2;
    const seen = new Set<string>();
    for (let page = 0; page < 3; page += 1) {
      const slice = ordered.slice(page * pageSize, page * pageSize + pageSize);
      for (const item of slice) {
        assert.equal(seen.has(item.id), false);
        seen.add(item.id);
      }
    }
    assert.equal(seen.size, cards.length);
    const across = keysAcrossPages(ordered, pageSize);
    assert.deepEqual(across, groupKeys(ordered));
    assert.equal(new Set(across).size, across.length);
  });

  it("orders rarity sections by the named sequence and ignores stored raritySortIndex", () => {
    const messy: Array<[string, string, number]> = [
      ["ar", "AR", 1],
      ["rr", "RR", 2],
      ["sar", "SAR", 3],
      ["sr", "SR", 4],
      ["ur", "UR", 5],
      ["mur", "MUR", 99],
      ["fur", "FUR", 99],
      ["r", "R", 99],
      ["u", "U", 99],
      ["c", "C", 99],
      ["ace", "ACE", 0],
      ["ma", "MA", 0],
      ["shiny", "R閃", 0],
    ];
    const cards = messy.map(([id, rarityTier, raritySortIndex], index) =>
      card({
        id,
        setCode: "M6a",
        cardSet: "30th CELEBRATION",
        cardNumber: `${index + 1}/103`,
        rarityTier,
        raritySortIndex: Number(raritySortIndex),
      }),
    );
    const blank = card({
      id: "blank",
      setCode: "M6a",
      cardSet: "30th CELEBRATION",
      cardNumber: "99/103",
      rarity: null,
      rarityTier: null,
      raritySortIndex: 0,
    });
    const ordered = sortSinglesForStorefront([...cards, blank], "newest");
    assert.deepEqual(
      ordered.map((item) => item.id),
      ["mur", "fur", "sar", "sr", "ar", "rr", "r", "c", "ace", "ma", "shiny", "u", "ur", "blank"],
    );
  });

  it("continues one group onto the next page instead of starting it again later", () => {
    const series = Array.from({ length: 5 }, (_, index) =>
      card({
        id: `sar-${index}`,
        setCode: "M6a",
        cardSet: "30th CELEBRATION",
        cardNumber: `${index + 1}/103`,
        rarityTier: "SAR",
        setSortIndex: 1,
        raritySortIndex: 1,
      }),
    );
    const next = card({
      id: "later",
      setCode: "SV8a",
      cardSet: "超電突圍",
      rarityTier: "SR",
      setSortIndex: 2,
      raritySortIndex: 2,
    });
    const ordered = sortSinglesForStorefront([...series, next], "newest");
    const firstPage = groupStorefrontSingles(ordered.slice(0, 3));
    const secondPage = groupStorefrontSingles(ordered.slice(3, 6));
    assert.equal(firstPage.length, 1);
    assert.equal(firstPage[0]?.heading, "M6a | 30th CELEBRATION · SAR");
    assert.equal(secondPage[0]?.heading, "M6a | 30th CELEBRATION · SAR");
    assert.equal(secondPage[1]?.heading, "SV8a | 超電突圍 · SR");
    assert.deepEqual(keysAcrossPages(ordered, 3), ["M6a\u0000SAR", "SV8a\u0000SR"]);
  });
});

describe("singles listing detection", () => {
  it("groups only a singles filter", () => {
    assert.equal(isSinglesListing({ types: ["SINGLE"] }), true);
    assert.equal(isSinglesListing({ type: "SINGLE" }), true);
    assert.equal(isSinglesListing({ types: ["SINGLE", "SINGLE"] }), true);
    assert.equal(isSinglesListing({ types: ["SINGLE", "SEALED_BOX"] }), false);
    assert.equal(isSinglesListing({ types: [] }), false);
  });
});

describe("demo singles pages", () => {
  it("pages stored rarities without inventing a tier or repeating a card", async () => {
    const singles = DEMO_PRODUCTS.filter((product) => product.type === "SINGLE");
    assert.equal(blankRarityCount(singles), 0);

    const seen = new Set<string>();
    const headings: string[] = [];
    for (let page = 1; page <= 2; page += 1) {
      const data = await getProducts({ page, pageSize: 2, type: "SINGLE" });
      assert.ok(data.seriesNames);
      const groups = groupStorefrontSingles(data.products, data.seriesNames);
      for (const group of groups) {
        assert.equal(group.heading.startsWith(`${BLANK_SERIES_LABEL} |`), true, group.heading);
        assert.equal(group.heading.includes(" · SAR"), false, group.heading);
        assert.equal(group.heading.includes(" · SR"), false, group.heading);
        headings.push(group.heading);
      }
      for (const product of data.products) {
        assert.equal(seen.has(product.id), false);
        seen.add(product.id);
        assert.equal(product.storedRarityTier ?? null, null);
        assert.equal(product.storedSetCode ?? null, null);
      }
    }
    assert.equal(seen.size, singles.length);
    assert.deepEqual(headings, [
      `${BLANK_SERIES_LABEL} | Scarlet & Violet—151 · Common`,
      `${BLANK_SERIES_LABEL} | Evolving Skies · Secret Rare`,
      `${BLANK_SERIES_LABEL} | Scarlet & Violet—151 · Special Illustration Rare`,
      `${BLANK_SERIES_LABEL} | Scarlet & Violet—151 · Ultra Rare`,
    ]);
  });
});
