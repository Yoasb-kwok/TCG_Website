import assert from "node:assert/strict";
import test from "node:test";
import { isStorefrontOptionHidden } from "./storefront-visibility";
import { supplementTaxonomyGroups, fallbackTaxonomyGroups } from "./taxonomy-fallback";
import {
  deleteTaxonomyRow,
  parseTaxonomyKind,
  TAXONOMY_BUILT_IN_DELETE_MESSAGE,
  TAXONOMY_NOT_FOUND_MESSAGE,
  TaxonomyError,
  taxonomyErrorResponse,
  type TaxonomyDeleteStore,
} from "./taxonomy-mutations";
import { ALL_TAXONOMY_KINDS, type TaxonomyKind, type TaxonomyOptionDto } from "./taxonomy-types";

function stored(
  id: string,
  kind: TaxonomyKind,
  value: string,
  overrides: Partial<TaxonomyOptionDto> = {},
): TaxonomyOptionDto {
  return {
    id,
    kind,
    value,
    label: value,
    sortIndex: 0,
    parentValue: null,
    cardSuffix: null,
    active: true,
    ...overrides,
  };
}

function memoryStore(rows: TaxonomyOptionDto[]) {
  const calls: unknown[] = [];
  const store: TaxonomyDeleteStore = {
    async deleteMany({ where }) {
      calls.push(where);
      const before = rows.length;
      for (let i = rows.length - 1; i >= 0; i--) {
        const row = rows[i];
        if (row.id === where.id && (!where.kind || row.kind === where.kind)) rows.splice(i, 1);
      }
      return { count: before - rows.length };
    },
  };
  return { rows, calls, store };
}

function emptyGrouped(): Record<TaxonomyKind, TaxonomyOptionDto[]> {
  return Object.fromEntries(ALL_TAXONOMY_KINDS.map((kind) => [kind, []])) as unknown as Record<
    TaxonomyKind,
    TaxonomyOptionDto[]
  >;
}

const NO_SUPPLEMENTS = {
  setCodes: [],
  rarities: [],
  categories: [],
  attributes: [],
  productTypes: [],
  cardNumbers: [],
  languages: [],
};

test("deleting one POKEMON_ATTRIBUTE removes only that exact row", async () => {
  const { rows, store } = memoryStore([
    stored("id-chao", "POKEMON_ATTRIBUTE", "超"),
    stored("id-psychic", "POKEMON_ATTRIBUTE", "Psychic"),
    stored("id-fire-zh", "POKEMON_ATTRIBUTE", "火"),
    stored("id-fire-en", "POKEMON_ATTRIBUTE", "Fire"),
    stored("id-set", "SET_CODE", "Psychic"),
  ]);

  await deleteTaxonomyRow(store, "id-psychic", "POKEMON_ATTRIBUTE");

  assert.deepEqual(
    rows.map((row) => row.id),
    ["id-chao", "id-fire-zh", "id-fire-en", "id-set"],
  );
  assert.ok(rows.some((row) => row.value === "超"));
  assert.ok(rows.some((row) => row.value === "火"));
});

test("a kind mismatch never deletes a row of another kind", async () => {
  const { rows, store } = memoryStore([stored("shared-id", "SET_CODE", "M3")]);
  await assert.rejects(
    () => deleteTaxonomyRow(store, "shared-id", "POKEMON_ATTRIBUTE"),
    (err: unknown) => err instanceof TaxonomyError && err.status === 404,
  );
  assert.equal(rows.length, 1);
});

test("deleting a missing id is a clean 404, not a raw Prisma P2025", async () => {
  const { rows, store } = memoryStore([stored("id-chao", "POKEMON_ATTRIBUTE", "超能")]);
  await assert.rejects(
    () => deleteTaxonomyRow(store, "already-gone", "POKEMON_ATTRIBUTE"),
    (err: unknown) =>
      err instanceof TaxonomyError && err.status === 404 && err.message === TAXONOMY_NOT_FOUND_MESSAGE,
  );
  assert.equal(rows.length, 1);

  const prismaError = Object.assign(
    new Error(
      "Invalid `prisma.taxonomyOption.delete()` invocation: An operation failed because it depends on one or more records that were required but not found. No record was found for a delete.",
    ),
    { code: "P2025" },
  );
  const response = taxonomyErrorResponse(prismaError, "刪除失敗");
  assert.equal(response.status, 404);
  assert.equal(response.error, TAXONOMY_NOT_FOUND_MESSAGE);
  assert.doesNotMatch(response.error, /prisma|invocation/i);
});

test("unexpected errors never leak their raw message", () => {
  const original = console.error;
  console.error = () => {};
  try {
    const response = taxonomyErrorResponse(
      new Error("Invalid `prisma.taxonomyOption.update()` invocation: connection reset"),
      "更新失敗",
    );
    assert.deepEqual(response, { status: 500, error: "更新失敗" });
  } finally {
    console.error = original;
  }
  assert.deepEqual(taxonomyErrorResponse({ code: "P2002" }, "新增失敗"), {
    status: 409,
    error: "已有相同代碼的標籤",
  });
  assert.deepEqual(taxonomyErrorResponse(new TaxonomyError("請選擇系列", 400), "x"), {
    status: 400,
    error: "請選擇系列",
  });
});

test("built-in and product-derived ids are refused for every kind without touching the table", async () => {
  for (const kind of ALL_TAXONOMY_KINDS) {
    const parent = kind === "CARD_NUMBER" ? "M3" : "";
    const { rows, calls, store } = memoryStore([stored("id-chao", "POKEMON_ATTRIBUTE", "超")]);
    await assert.rejects(
      () => deleteTaxonomyRow(store, `fallback:${kind}:${parent}:Psychic`, kind),
      (err: unknown) =>
        err instanceof TaxonomyError &&
        err.status === 400 &&
        err.message === TAXONOMY_BUILT_IN_DELETE_MESSAGE,
    );
    assert.equal(calls.length, 0);
    assert.equal(rows.length, 1);
  }
  const { store } = memoryStore([]);
  await assert.rejects(
    () => deleteTaxonomyRow(store, "fallback:NOPE"),
    (err: unknown) => err instanceof TaxonomyError && err.status === 404,
  );
});

test("kind query values are validated", () => {
  assert.equal(parseTaxonomyKind(null), undefined);
  assert.equal(parseTaxonomyKind("POKEMON_ATTRIBUTE"), "POKEMON_ATTRIBUTE");
  assert.throws(
    () => parseTaxonomyKind("pokemon_attribute; drop"),
    (err: unknown) => err instanceof TaxonomyError && err.status === 400,
  );
});

test("saving one attribute keeps the built-in Chinese attributes listed", () => {
  const before = fallbackTaxonomyGroups().POKEMON_ATTRIBUTE.map((row) => row.value);
  assert.ok(before.includes("超"));

  const grouped = emptyGrouped();
  grouped.POKEMON_ATTRIBUTE = [stored("db-chaoneng", "POKEMON_ATTRIBUTE", "超能")];
  const after = supplementTaxonomyGroups(grouped, { ...NO_SUPPLEMENTS, attributes: ["Psychic"] })
    .POKEMON_ATTRIBUTE;

  for (const value of before) {
    assert.ok(after.some((row) => row.value === value), `built-in ${value} disappeared`);
  }
  assert.equal(after.find((row) => row.value === "超能")?.id, "db-chaoneng");
  assert.equal(after.find((row) => row.value === "Psychic")?.id, "fallback:POKEMON_ATTRIBUTE::Psychic");
  assert.equal(new Set(after.map((row) => row.id)).size, after.length);
});

test("deleting a stored English attribute leaves Chinese built-ins and rows intact", async () => {
  const dbRows = [
    stored("db-chao", "POKEMON_ATTRIBUTE", "超"),
    stored("db-psychic", "POKEMON_ATTRIBUTE", "Psychic"),
  ];
  const { rows, store } = memoryStore(dbRows);
  await deleteTaxonomyRow(store, "db-psychic", "POKEMON_ATTRIBUTE");

  const grouped = emptyGrouped();
  grouped.POKEMON_ATTRIBUTE = rows;
  const listed = supplementTaxonomyGroups(grouped, NO_SUPPLEMENTS).POKEMON_ATTRIBUTE;
  assert.equal(listed.find((row) => row.value === "超")?.id, "db-chao");
  assert.ok(listed.some((row) => row.value === "火"));
  assert.equal(listed.some((row) => row.value === "Psychic"), false);
});

test("a product-derived English attribute can be hidden instead of deleted", () => {
  const grouped = emptyGrouped();
  grouped.POKEMON_ATTRIBUTE = [
    stored("db-psychic", "POKEMON_ATTRIBUTE", "Psychic", { active: false }),
  ];
  const listed = supplementTaxonomyGroups(grouped, { ...NO_SUPPLEMENTS, attributes: ["Psychic"] })
    .POKEMON_ATTRIBUTE;
  const psychic = listed.filter((row) => row.value === "Psychic");
  assert.equal(psychic.length, 1);
  assert.equal(psychic[0].active, false);
  assert.equal(isStorefrontOptionHidden(listed, "Psychic"), true);
  assert.equal(isStorefrontOptionHidden(listed, "超"), false);
});
