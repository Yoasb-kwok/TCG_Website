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
});
