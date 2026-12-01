import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import { setVariantCommerceFlags } from "@/lib/phase2/store";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }
  let body: { designatedSale?: unknown; isPreorder?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "資料格式不正確" }, { status: 400 });
  }
  if (
    (body.designatedSale !== undefined && typeof body.designatedSale !== "boolean") ||
    (body.isPreorder !== undefined && typeof body.isPreorder !== "boolean")
  ) {
    return NextResponse.json({ error: "designatedSale 與 isPreorder 必須是布林值" }, { status: 400 });
  }
  const { id } = await params;
  const result = await setVariantCommerceFlags(getPrisma(), id, {
    designatedSale: body.designatedSale as boolean | undefined,
    isPreorder: body.isPreorder as boolean | undefined,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ variant: result.variant });
}
