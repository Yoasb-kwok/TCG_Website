import { generateCardNumberRange, replaceCardNumberSuffix, cardNumberLabel } from "@/lib/card-number-format";
import { PRODUCT_TYPES } from "@/lib/constants";
import {
  parseFallbackTaxonomyId,
  storefrontGameTaxonomyRows,
  storefrontInStockTaxonomyRows,
  storefrontLanguageTaxonomyRows,
  storefrontSortTaxonomyRows,
} from "@/lib/storefront-filter-taxonomy";
import {
  supplementTaxonomyGroups,
  type TaxonomySupplements,
} from "@/lib/taxonomy-fallback";
import {
  deleteTaxonomyRow,
  isFallbackTaxonomyId,
  TAXONOMY_NOT_FOUND_MESSAGE,
  TaxonomyError,
} from "@/lib/taxonomy-mutations";
import type { TaxonomyKind, TaxonomyOptionDto } from "@/lib/taxonomy-types";
import type { PrismaClient } from "@/generated/prisma/client";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

/** 避免 dev HMR 沿用舊 Prisma client（無 taxonomyOption → .count 報錯） */
function taxonomy(prisma: PrismaClient) {
  const delegate = (
    prisma as PrismaClient & { taxonomyOption?: PrismaClient["taxonomyOption"] }
  ).taxonomyOption;
  if (!delegate) {
    throw new TaxonomyError(
      "Prisma 尚未包含 TaxonomyOption 模型。請執行 npm run db:generate 後重啟 npm run dev。",
      500,
    );
  }
  return delegate;
}

function mapRow(row: {
  id: string;
  kind: string;
  value: string;
  label: string;
  sortIndex: number;
  parentValue: string | null;
  cardSuffix?: string | null;
  active: boolean;
}): TaxonomyOptionDto {
  return {
    id: row.id,
    kind: row.kind as TaxonomyKind,
    value: row.value,
    label: row.label,
    sortIndex: row.sortIndex,
    parentValue: row.parentValue,
    cardSuffix: row.cardSuffix ?? null,
    active: row.active,
  };
}

const DEFAULT_PRODUCT_TYPE_ROWS = [
  { value: "SINGLE", label: "單卡", sortIndex: 0 },
  { value: "SEALED_BOX", label: "封盒", sortIndex: 1 },
  { value: "BOOSTER_PACK", label: "補充包", sortIndex: 2 },
  { value: "GIFT_BOX", label: "禮盒", sortIndex: 3 },
  { value: "ACCESSORY", label: "配件", sortIndex: 4 },
] as const;

/** 確保商品類型標籤存在（新環境或舊庫升級） */
export async function ensureProductTypeTaxonomy() {
  if (!isDatabaseConfigured()) return;
  const prisma = getPrisma();
  const tx = taxonomy(prisma);
  for (const row of DEFAULT_PRODUCT_TYPE_ROWS) {
    // Prisma upsert 不支援複合唯一鍵中 parentValue 為 null
    const existing = await tx.findFirst({
      where: {
        kind: "PRODUCT_TYPE",
        value: row.value,
        parentValue: null,
      },
    });
    if (existing) {
      await tx.update({
        where: { id: existing.id },
        data: {
          label: row.label,
          sortIndex: row.sortIndex,
        },
      });
    } else {
      await tx.create({
        data: {
          kind: "PRODUCT_TYPE",
          value: row.value,
          label: row.label,
          sortIndex: row.sortIndex,
          parentValue: null,
        },
      });
    }
  }
}

async function ensureKindRows(
  kind: TaxonomyKind,
  rows: { value: string; label: string; sortIndex: number }[],
): Promise<number> {
  const tx = taxonomy(getPrisma());
  const existing = await tx.findMany({
    where: { kind, parentValue: null },
    select: { value: true },
  });
  const seen = new Set(existing.map((row) => row.value.toLocaleLowerCase("en-US")));
  const missing: {
    kind: TaxonomyKind;
    value: string;
    label: string;
    sortIndex: number;
    parentValue: null;
  }[] = [];
  for (const row of rows) {
    const value = row.value.trim();
    const label = row.label.trim();
    if (!value || !label) continue;
    const key = value.toLocaleLowerCase("en-US");
    if (seen.has(key)) continue;
    seen.add(key);
    missing.push({ kind, value, label, sortIndex: row.sortIndex, parentValue: null });
  }
  if (missing.length === 0) return 0;
  const created = await tx.createMany({ data: missing, skipDuplicates: true });
  return created.count;
}

/** Control rows stay visible until an admin turns one off. */
async function ensureStorefrontControlTaxonomy(extraLanguages: string[] = []) {
  const batches: [TaxonomyKind, { value: string; label: string; sortIndex: number }[]][] = [
    ["GAME", storefrontGameTaxonomyRows()],
    ["LANGUAGE", storefrontLanguageTaxonomyRows(extraLanguages)],
    ["SORT", storefrontSortTaxonomyRows()],
    ["IN_STOCK", storefrontInStockTaxonomyRows()],
  ];
  for (const [kind, rows] of batches) {
    try {
      await ensureKindRows(kind, rows);
    } catch (error) {
      console.error(`${kind} taxonomy skipped`, error);
    }
  }
}

export async function ensureDefaultTaxonomy() {
  if (!isDatabaseConfigured()) return;
  await ensureProductTypeTaxonomy();
  await ensureStorefrontControlTaxonomy();
}

export async function listTaxonomyOptions(
  kind?: TaxonomyKind,
  parentValue?: string | null,
  activeOnly = true,
): Promise<TaxonomyOptionDto[]> {
  if (!isDatabaseConfigured()) return [];
  await ensureDefaultTaxonomy();
  const prisma = getPrisma();

  const rows = await taxonomy(prisma).findMany({
    where: {
      ...(kind ? { kind } : {}),
      ...(parentValue !== undefined
        ? { parentValue: parentValue ?? null }
        : {}),
      ...(activeOnly ? { active: true } : {}),
    },
    orderBy: [{ kind: "asc" }, { sortIndex: "asc" }, { label: "asc" }],
  });

  return rows.map(mapRow);
}

const EMPTY_OBSERVED: TaxonomySupplements = {
  setCodes: [],
  rarities: [],
  categories: [],
  attributes: [],
  productTypes: [],
  cardNumbers: [],
  languages: [],
};

function uniqueLabels(values: Array<string | null | undefined>): { value: string; label: string }[] {
  const seen = new Set<string>();
  const items: { value: string; label: string }[] = [];
  for (const raw of values) {
    const value = raw?.trim() ?? "";
    if (!value || seen.has(value)) continue;
    seen.add(value);
    items.push({ value, label: value });
  }
  return items;
}

/**
 * Read-only. Product rows and the card catalog already carry series, rarity,
 * category, and collector numbers even when TaxonomyOption was only partially seeded.
 */
async function loadObservedTaxonomyValues(): Promise<TaxonomySupplements> {
  const prisma = getPrisma();
  const products = await prisma.product.findMany({
    select: {
      setCode: true,
      cardSet: true,
      rarityTier: true,
      rarity: true,
      cardCategory: true,
      pokemonType: true,
      type: true,
      language: true,
    },
  });
  let setRows: { code: string; nameZhTw: string | null; nameEn: string | null }[] = [];
  let cardRows: { collectorNumber: string; set: { code: string } }[] = [];
  try {
    setRows = await prisma.catalogSet.findMany({
      select: { code: true, nameZhTw: true, nameEn: true },
    });
  } catch {
    setRows = [];
  }
  try {
    cardRows = await prisma.catalogCard.findMany({
      select: { collectorNumber: true, set: { select: { code: true } } },
      take: 4000,
    });
  } catch {
    cardRows = [];
  }

  const setCodes = uniqueLabels([
    ...products.flatMap((product) => [product.setCode, product.cardSet]),
    ...setRows.flatMap((set) => [set.code, set.nameZhTw, set.nameEn]),
  ]);
  const typeLabels = new Map<string, string>(PRODUCT_TYPES.map((type) => [type.value, type.label]));
  return {
    setCodes,
    rarities: uniqueLabels(products.flatMap((product) => [product.rarityTier, product.rarity])),
    categories: uniqueLabels(products.map((product) => product.cardCategory)),
    attributes: uniqueLabels(products.map((product) => product.pokemonType)).map((item) => item.value),
    productTypes: uniqueLabels(products.map((product) => product.type)).map((item) => ({
      value: item.value,
      label: typeLabels.get(item.value) ?? item.label,
    })),
    cardNumbers: cardRows
      .map((card) => ({
        parent: card.set.code.trim(),
        value: card.collectorNumber.trim(),
      }))
      .filter((card) => card.parent && card.value),
    languages: uniqueLabels(products.map((product) => product.language)).map((item) => item.value),
  };
}

export async function listTaxonomyGrouped(
  activeOnly = false,
): Promise<Record<TaxonomyKind, TaxonomyOptionDto[]>> {
  let rows: TaxonomyOptionDto[] = [];
  if (isDatabaseConfigured()) {
    try {
      rows = await listTaxonomyOptions(undefined, undefined, activeOnly);
    } catch {
      rows = [];
    }
  }

  const grouped = {
    SET_CODE: [] as TaxonomyOptionDto[],
    RARITY: [] as TaxonomyOptionDto[],
    CARD_NUMBER: [] as TaxonomyOptionDto[],
    CARD_CATEGORY: [] as TaxonomyOptionDto[],
    POKEMON_ATTRIBUTE: [] as TaxonomyOptionDto[],
    PRODUCT_TYPE: [] as TaxonomyOptionDto[],
    GAME: [] as TaxonomyOptionDto[],
    LANGUAGE: [] as TaxonomyOptionDto[],
    SORT: [] as TaxonomyOptionDto[],
    IN_STOCK: [] as TaxonomyOptionDto[],
  };
  for (const row of rows) {
    if (grouped[row.kind]) grouped[row.kind].push(row);
  }

  let observed = EMPTY_OBSERVED;
  if (isDatabaseConfigured()) {
    try {
      observed = await loadObservedTaxonomyValues();
    } catch {
      observed = EMPTY_OBSERVED;
    }
    try {
      const created = await ensureKindRows(
        "LANGUAGE",
        storefrontLanguageTaxonomyRows(observed.languages),
      );
      if (created > 0) {
        const refreshed = await taxonomy(getPrisma()).findMany({
          where: activeOnly ? { active: true } : {},
          orderBy: [{ kind: "asc" }, { sortIndex: "asc" }, { label: "asc" }],
        });
        rows = refreshed.map(mapRow);
        for (const key of Object.keys(grouped) as TaxonomyKind[]) grouped[key] = [];
        for (const row of rows) {
          if (grouped[row.kind]) grouped[row.kind].push(row);
        }
      }
    } catch (error) {
      console.error("observed language taxonomy skipped", error);
    }
  }
  return supplementTaxonomyGroups(grouped, observed);
}

export async function getTaxonomySortMaps() {
  const [sets, rarities] = await Promise.all([
    listTaxonomyOptions("SET_CODE"),
    listTaxonomyOptions("RARITY"),
  ]);
  return {
    setCode: Object.fromEntries(sets.map((s) => [s.value, s.sortIndex])),
    rarityTier: Object.fromEntries(rarities.map((r) => [r.value, r.sortIndex])),
  };
}

export function getSortIndexFromMap(
  map: Record<string, number>,
  value: string | null | undefined,
  fallback: number,
) {
  if (!value) return fallback;
  return map[value] ?? fallback;
}

export async function createTaxonomyOption(input: {
  kind: TaxonomyKind;
  value: string;
  label: string;
  parentValue?: string | null;
  cardSuffix?: string | null;
}) {
  const prisma = getPrisma();
  // The unique index treats NULL parentValue as distinct, so duplicates must be checked here.
  const duplicate = await taxonomy(prisma).findFirst({
    where: {
      kind: input.kind,
      parentValue: input.parentValue?.trim() || null,
      value: input.value.trim(),
    },
    select: { id: true },
  });
  if (duplicate) throw new TaxonomyError("已有相同代碼的標籤", 409);
  const max = await taxonomy(prisma).aggregate({
    where: { kind: input.kind, parentValue: input.parentValue ?? null },
    _max: { sortIndex: true },
  });
  const sortIndex = (max._max?.sortIndex ?? -1) + 1;

  const row = await taxonomy(prisma).create({
    data: {
      kind: input.kind,
      value: input.value.trim(),
      label: input.label.trim(),
      parentValue: input.parentValue?.trim() || null,
      cardSuffix:
        input.kind === "SET_CODE" && input.cardSuffix !== undefined
          ? input.cardSuffix?.replace(/^\//, "").trim() || null
          : undefined,
      sortIndex,
    },
  });
  return mapRow(row);
}

export async function updateTaxonomyOption(
  id: string,
  data: Partial<{
    label: string;
    value: string;
    parentValue: string | null;
    cardSuffix: string | null;
    active: boolean;
  }>,
) {
  const prisma = getPrisma();
  const existing = await taxonomy(prisma).findUnique({ where: { id } });
  if (!existing) throw new TaxonomyError(TAXONOMY_NOT_FOUND_MESSAGE, 404);
  const row = await taxonomy(prisma).update({
    where: { id },
    data: {
      ...(data.label !== undefined ? { label: data.label.trim() } : {}),
      ...(data.value !== undefined ? { value: data.value.trim() } : {}),
      ...(data.parentValue !== undefined
        ? { parentValue: data.parentValue?.trim() || null }
        : {}),
      ...(data.cardSuffix !== undefined
        ? { cardSuffix: data.cardSuffix?.replace(/^\//, "").trim() || null }
        : {}),
      ...(data.active !== undefined ? { active: data.active } : {}),
    },
  });

  if (
    existing?.kind === "SET_CODE" &&
    data.cardSuffix !== undefined &&
    existing.value
  ) {
    const newSuffix = data.cardSuffix?.replace(/^\//, "").trim() || null;
    if (newSuffix && newSuffix !== existing.cardSuffix) {
      await syncCardNumbersToSuffix(existing.value, newSuffix);
    }
  }

  return mapRow(row);
}

/** Turns a fallback taxonomy id into a real row without changing rows that already exist. */
export async function materializeTaxonomyOption(
  id: string,
  data: Partial<{
    label: string;
    value: string;
    parentValue: string | null;
    cardSuffix: string | null;
    active: boolean;
    sortIndex: number;
  }>,
) {
  const parsed = parseFallbackTaxonomyId(id);
  if (!parsed) throw new TaxonomyError(TAXONOMY_NOT_FOUND_MESSAGE, 404);

  const prisma = getPrisma();
  const tx = taxonomy(prisma);
  const value = (data.value ?? parsed.value).trim();
  const parentValue =
    data.parentValue !== undefined ? data.parentValue?.trim() || null : parsed.parentValue;
  const existing =
    (await tx.findFirst({ where: { kind: parsed.kind, parentValue, value } })) ??
    (await tx.findFirst({
      where: {
        kind: parsed.kind,
        parentValue,
        value: { equals: value, mode: "insensitive" },
      },
    }));
  if (existing) {
    return updateTaxonomyOption(existing.id, { active: data.active });
  }

  const label = (data.label ?? value).trim() || value;
  const row = await tx.create({
    data: {
      kind: parsed.kind,
      value,
      label,
      parentValue,
      sortIndex: data.sortIndex ?? 0,
      active: data.active ?? true,
      cardSuffix:
        parsed.kind === "SET_CODE"
          ? data.cardSuffix?.replace(/^\//, "").trim() || null
          : undefined,
    },
  });
  return mapRow(row);
}

export async function syncCardNumbersToSuffix(setCode: string, newSuffix: string) {
  const clean = newSuffix.replace(/^\//, "").trim();
  if (!clean) return { cardNumbers: 0, products: 0 };

  const prisma = getPrisma();
  const tx = taxonomy(prisma);

  const cardNumbers = await tx.findMany({
    where: { kind: "CARD_NUMBER", parentValue: setCode.trim() },
  });

  let cardNumberUpdates = 0;
  for (const row of cardNumbers) {
    const updated = replaceCardNumberSuffix(row.value, clean);
    if (!updated || updated === row.value) continue;
    await tx.update({
      where: { id: row.id },
      data: { value: updated, label: cardNumberLabel(updated) },
    });
    cardNumberUpdates++;
  }

  const products = await prisma.product.findMany({
    where: { setCode: setCode.trim(), cardNumber: { not: null } },
    select: { id: true, cardNumber: true },
  });

  let productUpdates = 0;
  for (const product of products) {
    if (!product.cardNumber) continue;
    const updated = replaceCardNumberSuffix(product.cardNumber, clean);
    if (!updated || updated === product.cardNumber) continue;
    await prisma.product.update({
      where: { id: product.id },
      data: { cardNumber: updated },
    });
    productUpdates++;
  }

  return { cardNumbers: cardNumberUpdates, products: productUpdates };
}

export async function saveSetCardSuffix(setCode: string, suffix: string) {
  const prisma = getPrisma();
  const clean = suffix.replace(/^\//, "").trim();
  if (!clean) throw new TaxonomyError("請填寫固定編號", 400);
  const setRow = await taxonomy(prisma).findFirst({
    where: { kind: "SET_CODE", value: setCode.trim() },
  });
  if (!setRow) throw new TaxonomyError("找不到系列", 404);

  const row = await taxonomy(prisma).update({
    where: { id: setRow.id },
    data: { cardSuffix: clean },
  });

  if (setRow.cardSuffix !== clean) {
    await syncCardNumbersToSuffix(setCode, clean);
  }

  return mapRow(row);
}

export async function batchGenerateCardNumbers(input: {
  setCode: string;
  suffix: string;
  min: number;
  max: number;
  padWidth?: number;
}) {
  const setCode = input.setCode.trim();
  const suffix = input.suffix.replace(/^\//, "").trim();
  if (!setCode) throw new TaxonomyError("請選擇系列", 400);
  if (!suffix) throw new TaxonomyError("請填寫固定編號（/ 後面的數字）", 400);
  const min = Math.floor(input.min);
  const max = Math.floor(input.max);
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    throw new TaxonomyError("請填寫有效的最小與最大編號", 400);
  }
  if (min < 0 || max < 0) throw new TaxonomyError("編號不可為負數", 400);
  if (min > max) throw new TaxonomyError("最小編號不可大於最大編號", 400);
  const count = max - min + 1;
  if (count > 500) throw new TaxonomyError("一次最多產生 500 筆卡號", 400);

  const prisma = getPrisma();
  await saveSetCardSuffix(setCode, suffix);

  const items = generateCardNumberRange(
    min,
    max,
    suffix,
    input.padWidth ?? 3,
  );

  const existing = await taxonomy(prisma).findMany({
    where: { kind: "CARD_NUMBER", parentValue: setCode },
    select: { value: true },
  });
  const existingSet = new Set(existing.map((e) => e.value));

  const maxSort = await taxonomy(prisma).aggregate({
    where: { kind: "CARD_NUMBER", parentValue: setCode },
    _max: { sortIndex: true },
  });
  let sortIndex = (maxSort._max?.sortIndex ?? -1) + 1;

  const toCreate = items.filter((item) => !existingSet.has(item.value));
  if (toCreate.length === 0) {
    return { created: 0, skipped: items.length, total: items.length };
  }

  await taxonomy(prisma).createMany({
    data: toCreate.map((item) => ({
      kind: "CARD_NUMBER" as const,
      value: item.value,
      label: item.label,
      parentValue: setCode,
      sortIndex: sortIndex++,
    })),
    skipDuplicates: true,
  });

  return {
    created: toCreate.length,
    skipped: items.length - toCreate.length,
    total: items.length,
  };
}

export async function deleteTaxonomyOption(id: string, expectedKind?: TaxonomyKind) {
  await deleteTaxonomyRow(taxonomy(getPrisma()), id, expectedKind);
}

export async function reorderTaxonomyOptions(
  kind: TaxonomyKind,
  orderedIds: string[],
  parentValue?: string | null,
) {
  const prisma = getPrisma();
  const tx = taxonomy(prisma);

  const fallbackRows = orderedIds.some(isFallbackTaxonomyId)
    ? new Map((await listTaxonomyGrouped(false))[kind].map((row) => [row.id, row]))
    : new Map<string, TaxonomyOptionDto>();

  const resolved: string[] = [];
  for (const id of orderedIds) {
    if (!isFallbackTaxonomyId(id)) {
      resolved.push(id);
      continue;
    }
    const parsed = parseFallbackTaxonomyId(id);
    if (!parsed || parsed.kind !== kind) continue;
    const source = fallbackRows.get(id);
    const row = await materializeTaxonomyOption(id, {
      label: source?.label,
      sortIndex: resolved.length,
    });
    resolved.push(row.id);
  }

  await prisma.$transaction(
    resolved.map((id, sortIndex) =>
      tx.updateMany({
        where: { id, kind },
        data: { sortIndex },
      }),
    ),
  );
  return listTaxonomyOptions(kind, parentValue);
}

export async function getTaxonomyLabel(
  kind: TaxonomyKind,
  value?: string | null,
): Promise<string> {
  if (!value) return "—";
  const options = await listTaxonomyOptions(kind);
  return options.find((o) => o.value === value)?.label ?? value;
}
