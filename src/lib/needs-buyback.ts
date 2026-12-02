import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

/** `undefined` means the request omitted the key and the stored flag stays. */
export function readNeedsBuyback(value: unknown): boolean | "omit" | "invalid" {
  if (value === undefined) return "omit";
  if (value === null || value === "") return false;
  if (typeof value === "boolean") return value;
  return "invalid";
}

/**
 * Writes ProductVariant.needsBuyback only when #66's column is already there.
 * Does not create the column and does not store the flag anywhere else.
 */
export async function persistNeedsBuyback(variantId: string, needsBuyback: boolean): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;
  const prisma = getPrisma();
  const rows = await prisma.$queryRaw<Array<{ exists: boolean }>>`
    SELECT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'ProductVariant'
        AND column_name = 'needsBuyback'
    ) AS "exists"
  `;
  if (!rows[0]?.exists) return false;
  await prisma.$executeRaw`
    UPDATE "ProductVariant"
    SET "needsBuyback" = ${needsBuyback}
    WHERE "id" = ${variantId}
  `;
  return true;
}
