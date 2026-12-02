import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import { readTierSettings, tierSettingsResponse, writeTierSettings } from "@/lib/phase2/store";
import { parseTierThresholdUpdate } from "@/lib/phase2/tier-settings";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

export async function GET() {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      tierSettingsResponse({
        storageReady: false,
        persisted: false,
        thresholds: { goldHkd: null, blackHkd: null, diamondHkd: null },
      }),
    );
  }

  const settings = await readTierSettings(getPrisma());
  return NextResponse.json(tierSettingsResponse(settings));
}

export async function PUT(request: NextRequest) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "資料格式不正確" }, { status: 400 });
  }

  const parsed = parseTierThresholdUpdate(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const saved = await writeTierSettings(getPrisma(), parsed.thresholds);
  if (!saved.ok) {
    return NextResponse.json({ error: saved.error }, { status: saved.status });
  }
  return NextResponse.json(saved.settings);
}
