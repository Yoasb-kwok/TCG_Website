import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import { isDatabaseConfigured } from "@/lib/prisma";
import { productNeedsRecycle, setProductRecycleFlag } from "@/lib/recycle-flag";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ needsRecycle: false, persisted: false });
  }
  const { id } = await params;
  try {
    return NextResponse.json({ needsRecycle: await productNeedsRecycle(id), persisted: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "未能讀取回收旗標";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }
  const body = (await request.json().catch(() => null)) as { needsRecycle?: unknown } | null;
  if (typeof body?.needsRecycle !== "boolean") {
    return NextResponse.json({ error: "請提供是否需回收" }, { status: 400 });
  }
  const { id } = await params;
  try {
    const needsRecycle = await setProductRecycleFlag(id, body.needsRecycle);
    return NextResponse.json({ needsRecycle, persisted: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "未能儲存回收旗標";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
