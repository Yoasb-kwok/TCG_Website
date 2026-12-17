import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { singleCardDisplayName, storedSingleTypeLabel } from "./single-display-name";

const bulb = {
  type: "SINGLE",
  name: "M1L 001/063 妙蛙種子 C",
  setCode: "M1L",
  cardSet: "M1L",
  cardNumber: "001/063",
  rarity: "C",
  rarityTier: "C",
};

describe("single card display name", () => {
  it("reorders a stored single into series, name, rarity and omits a blank type", () => {
    assert.equal(singleCardDisplayName(bulb, storedSingleTypeLabel({})), "M1L 妙蛙種子 C");
    assert.equal(singleCardDisplayName(bulb).includes("001/063"), false);
  });

  it("appends a filled card category and does not invent one from the name", () => {
    assert.equal(
      singleCardDisplayName(bulb, storedSingleTypeLabel({ cardCategory: "道具" })),
      "M1L 妙蛙種子 C 道具",
    );
    assert.equal(
      singleCardDisplayName(
        { ...bulb, name: "M1L 001/063 訓練家卡 C" },
        storedSingleTypeLabel({ cardCategory: null, pokemonType: null }),
      ),
      "M1L 訓練家卡 C",
    );
  });

  it("uses pokemonType only when card category is blank", () => {
    assert.equal(
      singleCardDisplayName(bulb, storedSingleTypeLabel({ cardCategory: "", pokemonType: "草" })),
      "M1L 妙蛙種子 C 草",
    );
    assert.equal(
      singleCardDisplayName(
        bulb,
        storedSingleTypeLabel({ cardCategory: "道具", pokemonType: "草" }),
      ),
      "M1L 妙蛙種子 C 道具",
    );
  });

  it("uses the existing category label and keeps multi-word card names", () => {
    assert.equal(storedSingleTypeLabel({ cardCategory: "POKEMON" }), "寶可夢");
    assert.equal(
      singleCardDisplayName(
        {
          ...bulb,
          name: "M1L 001/063 皮卡丘 VMAX RR",
          rarity: "RR",
          rarityTier: "RR",
        },
        "寶可夢",
      ),
      "M1L 皮卡丘 VMAX RR 寶可夢",
    );
  });

  it("leaves odd names and non-singles unchanged, and does not rewrite series codes", () => {
    assert.equal(
      singleCardDisplayName({
        type: "SINGLE",
        name: "寶可夢卡牌展示框",
        setCode: null,
        cardNumber: null,
        rarity: null,
      }),
      "寶可夢卡牌展示框",
    );
    assert.equal(
      singleCardDisplayName({
        type: "ACCESSORY",
        name: "M1L 001/063 妙蛙種子 C",
        setCode: "M1L",
        cardNumber: "001/063",
        rarity: "C",
      }),
      "M1L 001/063 妙蛙種子 C",
    );
    assert.equal(
      singleCardDisplayName({
        type: "SINGLE",
        name: "M6a-FP 012/080 噴火龍ex SAR",
        setCode: "M6a-FP",
        cardNumber: "012/080",
        rarity: "SAR",
        rarityTier: "SAR",
      }),
      "M6a-FP 噴火龍ex SAR",
    );
    assert.equal(
      singleCardDisplayName({
        type: "SINGLE",
        name: "M6a-FPK 001/015 皮卡丘 P",
        setCode: "M6a-FPK",
        cardNumber: "001/015",
        rarity: "P",
      }),
      "M6a-FPK 皮卡丘 P",
    );
    assert.equal(
      singleCardDisplayName({
        ...bulb,
        name: "M6a 001/063 妙蛙種子 C",
        setCode: "M6aF",
      }),
      "M6a 001/063 妙蛙種子 C",
    );
  });

  it("does not reorder when the stored number or rarity disagrees with the name", () => {
    assert.equal(
      singleCardDisplayName({ ...bulb, cardNumber: "002/063" }),
      "M1L 001/063 妙蛙種子 C",
    );
    assert.equal(singleCardDisplayName({ ...bulb, rarity: "SAR", rarityTier: "SAR" }), bulb.name);
  });

  it("drops the card number from 系列 卡號 名字 稀有度 and does not repeat the rarity", () => {
    const shown = singleCardDisplayName({
      type: "SINGLE",
      name: "M2 007/080 樂天河童 U",
      setCode: "M2",
      cardNumber: "007/080",
      rarity: "U",
      rarityTier: "U",
    });
    assert.equal(shown, "M2 樂天河童 U");
    assert.equal(shown.includes("007/080"), false);
    assert.equal(shown.endsWith("U U"), false);
  });

  it("appends a stored rarity when the name is only 系列 卡號 名字, and omits a blank rarity", () => {
    const base = {
      type: "SINGLE",
      name: "S8a 001/028 皮卡丘",
      setCode: "S8a",
      cardNumber: "001/028",
    };
    assert.equal(
      singleCardDisplayName({ ...base, rarity: "C", rarityTier: "C" }),
      "S8a 皮卡丘 C",
    );
    assert.equal(
      singleCardDisplayName({ ...base, rarity: null, rarityTier: null }),
      "S8a 皮卡丘",
    );
    assert.equal(
      singleCardDisplayName({ ...base, rarity: "C", rarityTier: "  " }).includes("001/028"),
      false,
    );
  });

  it("keeps a spaced card name and does not treat the last Chinese word as rarity", () => {
    assert.equal(
      singleCardDisplayName({
        type: "SINGLE",
        name: "M6a 002/103 阿羅拉 椰蛋樹",
        setCode: "M6a",
        cardNumber: "002/103",
        rarity: "U",
        rarityTier: "U",
      }),
      "M6a 阿羅拉 椰蛋樹 U",
    );
    assert.equal(
      singleCardDisplayName({
        type: "SINGLE",
        name: "M2a 105/193 伽勒爾 蛇紋熊",
        setCode: "M2a",
        cardNumber: "105/193",
        rarity: null,
        rarityTier: null,
      }),
      "M2a 伽勒爾 蛇紋熊",
    );
    assert.equal(
      singleCardDisplayName({
        type: "SINGLE",
        name: "SV6 015/101 厄鬼椪 碧草面具",
        setCode: "SV6",
        cardNumber: "015/101",
        rarityTier: "SAR",
        rarity: "SAR",
      }),
      "SV6 厄鬼椪 碧草面具 SAR",
    );
  });

  it("leaves accessory and odd names unchanged", () => {
    assert.equal(
      singleCardDisplayName({
        type: "ACCESSORY",
        name: "桌墊",
        setCode: null,
        cardNumber: null,
        rarity: null,
      }),
      "桌墊",
    );
    assert.equal(
      singleCardDisplayName({
        type: "SINGLE",
        name: "夜間擔架UR",
        setCode: null,
        cardNumber: null,
        rarity: "UR",
        rarityTier: "UR",
      }),
      "夜間擔架UR",
    );
  });
});
