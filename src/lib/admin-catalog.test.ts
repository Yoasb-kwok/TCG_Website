import assert from "node:assert/strict";
import test from "node:test";
import { createManualAccessory, updateManualAccessory } from "./admin-products";
import { catalogBuybackPatch, catalogBuybackPayload } from "./buyback-catalog";
import {
  accessoryTypeSetFromBody,
  adminCatalogReadModel,
  nonSingleSetTaxonomy,
  normalizeCatalogSetCode,
  normalizeNonSingleProductType,
} from "./catalog-fields";

const SORT_MAPS = { setCode: { M6a: 4, SV3: 15 } };

type VariantRow = {
  id: string;
  condition: string;
  isFoil: boolean;
  price: number;
  stock: number;
  sku: string;
  barcode: string | null;
  buybackPrice: number | null;
  targetBuybackQty: number | null;
  needsBuyback: boolean;
};

type ProductRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  type: string;
  language: string;
  cardSet: string | null;
  setCode: string | null;
  setSortIndex: number;
  images: { url: string }[];
  variants: VariantRow[];
};

type ProductCreateData = {
  name: string;
  slug: string;
  description?: string | null;
  type: string;
  language: string;
  cardSet?: string | null;
  setCode?: string | null;
  setSortIndex?: number;
  images?: { create?: { url: string } };
  variants: { create: Record<string, unknown> };
};

type ProductUpdateData = {
  name?: string;
  description?: string | null;
  type?: string;
  cardSet?: string | null;
  setCode?: string | null;
  setSortIndex?: number;
  images?: { create?: { url: string } };
};

function memoryCatalog() {
  const products = new Map<string, ProductRow>();
  const writes: { kind: string; data: Record<string, unknown> }[] = [];
  let n = 0;

  function present(row: ProductRow) {
    return {
      ...row,
      images: row.images.map((image) => ({ ...image })),
      variants: row.variants.map((variant) => ({ ...variant })),
    };
  }

  const db = {
    productVariant: {
      async findFirst() {
        return null;
      },
      async update({ where, data }: { where: { id: string }; data: Record<string, unknown> }) {
        writes.push({ kind: "variant", data: { ...data } });
        for (const product of products.values()) {
          const variant = product.variants.find((item) => item.id === where.id);
          if (!variant) continue;
          for (const [key, value] of Object.entries(data)) {
            if (value !== undefined) (variant as unknown as Record<string, unknown>)[key] = value;
          }
          return variant;
        }
        throw new Error(`missing variant ${where.id}`);
      },
    },
    product: {
      async create({ data }: { data: ProductCreateData }) {
        const id = `product-${++n}`;
        const variantInput = data.variants.create as Record<string, unknown>;
        writes.push({ kind: "create-variant", data: { ...variantInput } });
        const row: ProductRow = {
          id,
          name: data.name,
          slug: data.slug,
          description: data.description ?? null,
          type: data.type,
          language: data.language,
          cardSet: data.cardSet ?? null,
          setCode: data.setCode ?? null,
          setSortIndex: data.setSortIndex ?? 999,
          images: data.images?.create ? [data.images.create] : [],
          variants: [
            {
              id: `variant-${n}`,
              condition: String(variantInput.condition),
              isFoil: Boolean(variantInput.isFoil),
              price: Number(variantInput.price),
              stock: Number(variantInput.stock),
              sku: String(variantInput.sku),
              barcode: (variantInput.barcode as string | null) ?? null,
              buybackPrice: (variantInput.buybackPrice as number | null) ?? null,
              targetBuybackQty: (variantInput.targetBuybackQty as number | null) ?? null,
              needsBuyback: variantInput.needsBuyback === true,
            },
          ],
        };
        products.set(id, row);
        return present(row);
      },
      async update({ where, data }: { where: { id: string }; data: ProductUpdateData }) {
        const row = products.get(where.id);
        if (!row) throw new Error(`missing product ${where.id}`);
        const { images, ...rest } = data;
        writes.push({ kind: "product", data: { ...rest } });
        for (const [key, value] of Object.entries(rest)) {
          if (value !== undefined) (row as unknown as Record<string, unknown>)[key] = value;
        }
        if (images?.create) row.images = [images.create];
        return present(row);
      },
      async findUnique({ where }: { where: { id: string } }) {
        const row = products.get(where.id);
        return row ? present(row) : null;
      },
    },
    async $transaction(ops: Promise<unknown>[]) {
      return Promise.all(ops);
    },
  };

  return { db: db as never, writes };
}

test("accessory create persists type, set code, barcode, and the recycle flag", async () => {
  const store = memoryCatalog();
  const offer = catalogBuybackPayload(12.5, 4, true);
  assert.equal(offer.ok, true);
  if (!offer.ok) return;

  const created = await createManualAccessory(
    {
      name: "火箭兵團 皮長卡盒(日)",
      price: 0,
      stock: 0,
      barcode: "4521329431758",
      buybackPrice: offer.buybackPrice,
      targetBuybackQty: offer.targetBuybackQty,
      needsBuyback: offer.needsBuyback,
      type: " ACCESSORY ",
      setCode: " M6a ",
    },
    { db: store.db, sortMaps: SORT_MAPS },
  );

  assert.ok(created);
  assert.equal(created.type, "ACCESSORY");
  assert.equal(created.setCode, "M6a");
  assert.equal(created.cardSet, "M6a");
  assert.equal(created.setSortIndex, 4);
  assert.equal(created.variants[0]?.barcode, "4521329431758");
  assert.equal(created.variants[0]?.needsBuyback, true);
  assert.equal(created.variants[0]?.buybackPrice, 12.5);
  assert.equal(created.variants[0]?.targetBuybackQty, 4);
  assert.equal(store.writes.find((write) => write.kind === "create-variant")?.data.needsBuyback, true);
  assert.deepEqual(adminCatalogReadModel(created), {
    type: "ACCESSORY",
    setCode: "M6a",
    needsBuyback: true,
    buybackPrice: 12.5,
    targetBuybackQty: 4,
  });
});

test("admin read keeps price and quantity when only 是否需回收 changes", async () => {
  const store = memoryCatalog();
  const created = await createManualAccessory(
    {
      name: "合味道",
      price: 18,
      stock: 6,
      buybackPrice: 8,
      targetBuybackQty: 2,
      needsBuyback: false,
      type: "FOOD_BEVERAGE",
      setCode: "SV3",
    },
    { db: store.db, sortMaps: SORT_MAPS },
  );
  assert.ok(created);

  const flag = catalogBuybackPatch({ needsBuyback: true });
  assert.equal(flag.ok, true);
  if (!flag.ok) return;
  const updated = await updateManualAccessory(
    created.id,
    created.variants[0].id,
    {
      name: "合味道",
      price: 18,
      stock: 6,
      ...flag.data,
      ...accessoryTypeSetFromBody({ name: "合味道", price: 18, stock: 6, needsBuyback: true }),
    },
    { db: store.db, sortMaps: SORT_MAPS },
  );

  assert.ok(updated);
  assert.deepEqual(adminCatalogReadModel(updated), {
    type: "FOOD_BEVERAGE",
    setCode: "SV3",
    needsBuyback: true,
    buybackPrice: 8,
    targetBuybackQty: 2,
  });
  const variantWrite = store.writes.filter((write) => write.kind === "variant").at(-1);
  assert.equal(variantWrite?.data.needsBuyback, true);
  assert.equal("buybackPrice" in (variantWrite?.data ?? {}), false);
  assert.equal("targetBuybackQty" in (variantWrite?.data ?? {}), false);
});

test("accessory update writes type and set code, and an older payload leaves them in place", async () => {
  const store = memoryCatalog();
  const created = await createManualAccessory(
    {
      name: "火箭兵團 皮長卡盒(日)",
      price: 30,
      stock: 1,
      needsBuyback: true,
      buybackPrice: 15,
      targetBuybackQty: 1,
    },
    { db: store.db, sortMaps: SORT_MAPS },
  );
  assert.ok(created);
  assert.equal(created.type, "ACCESSORY");
  assert.equal(created.setCode, null);
  assert.equal(created.variants[0]?.needsBuyback, true);

  const typed = await updateManualAccessory(
    created.id,
    created.variants[0].id,
    {
      name: "火箭兵團 皮長卡盒(日)",
      price: 30,
      stock: 1,
      ...accessoryTypeSetFromBody({ type: "ACCESSORY", setCode: "M6a" }),
    },
    { db: store.db, sortMaps: SORT_MAPS },
  );
  assert.ok(typed);
  assert.deepEqual(adminCatalogReadModel(typed), {
    type: "ACCESSORY",
    setCode: "M6a",
    needsBuyback: true,
    buybackPrice: 15,
    targetBuybackQty: 1,
  });

  const kept = await updateManualAccessory(
    created.id,
    created.variants[0].id,
    {
      name: "皮長卡盒",
      description: "日版",
      price: 30,
      stock: 1,
      ...accessoryTypeSetFromBody({ name: "皮長卡盒", price: 30, stock: 1 }),
    },
    { db: store.db, sortMaps: SORT_MAPS },
  );
  assert.ok(kept);
  assert.equal(kept.type, "ACCESSORY");
  assert.equal(kept.setCode, "M6a");
  assert.equal(kept.cardSet, "M6a");
  assert.equal(kept.variants[0]?.needsBuyback, true);
  assert.equal(kept.variants[0]?.buybackPrice, 15);

  const cleared = await updateManualAccessory(
    created.id,
    created.variants[0].id,
    {
      name: "皮長卡盒",
      price: 30,
      stock: 1,
      ...accessoryTypeSetFromBody({ setCode: null, type: "GIFT_BOX" }),
    },
    { db: store.db, sortMaps: SORT_MAPS },
  );
  assert.ok(cleared);
  assert.equal(cleared.type, "GIFT_BOX");
  assert.equal(cleared.setCode, null);
  assert.equal(cleared.cardSet, null);
  assert.equal(cleared.setSortIndex, 999);
});

test("non-single types can store a set code, and SINGLE cannot use this writer", async () => {
  for (const type of ["ACCESSORY", "FOOD_BEVERAGE", "SEALED_BOX", "BOOSTER_PACK", "GIFT_BOX", "PLAYMAT"]) {
    const parsed = normalizeNonSingleProductType(type, "create");
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(parsed.value, type);
    const store = memoryCatalog();
    const created = await createManualAccessory(
      { name: type, price: 1, stock: 1, type, setCode: "SV3", needsBuyback: false },
      { db: store.db, sortMaps: SORT_MAPS },
    );
    assert.equal(created?.type, type);
    assert.equal(created?.setCode, "SV3");
    assert.equal(created?.setSortIndex, 15);
  }

  const single = normalizeNonSingleProductType("SINGLE", "patch");
  assert.equal(single.ok, false);
  const store = memoryCatalog();
  const created = await createManualAccessory(
    { name: "配件", price: 1, stock: 1 },
    { db: store.db, sortMaps: SORT_MAPS },
  );
  assert.ok(created);
  await assert.rejects(
    () =>
      updateManualAccessory(
        created.id,
        created.variants[0].id,
        { name: "配件", price: 1, stock: 1, type: "SINGLE" },
        { db: store.db, sortMaps: SORT_MAPS },
      ),
    /單卡/,
  );
  const reread = await (store.db as { product: { findUnique: (args: { where: { id: string } }) => Promise<ProductRow | null> } }).product.findUnique({
    where: { id: created.id },
  });
  assert.equal(reread?.type, "ACCESSORY");
  assert.equal(reread?.variants[0]?.buybackPrice ?? null, null);
});

test("CSV set codes apply to accessories and other non-single types", () => {
  assert.equal(nonSingleSetTaxonomy("ACCESSORY", "M6a", "火箭兵團 皮長卡盒(日)")?.setCode, "M6a");
  assert.equal(nonSingleSetTaxonomy("FOOD_BEVERAGE", "SV3", "合味道")?.setCode, "SV3");
  assert.equal(nonSingleSetTaxonomy("BOOSTER_PACK", "  ", "補充包"), null);
  assert.equal(nonSingleSetTaxonomy("SINGLE", "SV3", "皮卡丘"), null);
  assert.deepEqual(normalizeCatalogSetCode("  "), { ok: true, value: null });
  assert.deepEqual(normalizeCatalogSetCode(null), { ok: true, value: null });
  assert.equal(normalizeCatalogSetCode(12).ok, false);
  assert.deepEqual(accessoryTypeSetFromBody({}), {});
  assert.deepEqual(accessoryTypeSetFromBody({ name: "卡套" }), {});
  assert.deepEqual(accessoryTypeSetFromBody({ type: "ACCESSORY", setCode: "" }), {
    type: "ACCESSORY",
    setCode: "",
  });
});
