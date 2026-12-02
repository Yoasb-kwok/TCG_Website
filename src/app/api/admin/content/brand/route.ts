import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import { isDatabaseConfigured } from "@/lib/prisma";
import { getSiteBrand, saveSiteBrand } from "@/lib/site-brand";

export async function GET() {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;
  return NextResponse.json({ brand: await getSiteBrand() });
}

export async function PUT(request: NextRequest) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }

  const body = (await request.json().catch(() => null)) as {
    name?: unknown;
    logoUrl?: unknown;
  } | null;
  const name = typeof body?.name === "string" ? body.name : "";
  const logoUrl = typeof body?.logoUrl === "string" ? body.logoUrl : "";
  const brand = await saveSiteBrand({ name, logoUrl });
  return NextResponse.json({ brand });
}
