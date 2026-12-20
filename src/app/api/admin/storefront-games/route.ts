import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import { isDatabaseConfigured } from "@/lib/prisma";
import { parseStorefrontGames } from "@/lib/storefront-games";
import { readStorefrontGames, writeStorefrontGames } from "@/lib/storefront-games-store";

export async function GET() {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;
  const state = await readStorefrontGames();
  return NextResponse.json({ ...state, storageReady: isDatabaseConfigured() });
}

export async function PUT(request: NextRequest) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }

  const body = (await request.json().catch(() => null)) as { games?: unknown } | null;
  const parsed = parseStorefrontGames(body?.games);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const games = await writeStorefrontGames(parsed.games);
    return NextResponse.json({ games, persisted: true, storageReady: true });
  } catch (error) {
    console.error("storefront games save failed", error);
    return NextResponse.json({ error: "儲存失敗，請稍後再試" }, { status: 500 });
  }
}
