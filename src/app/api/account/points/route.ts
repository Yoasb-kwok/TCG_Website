import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { authorizeOwnPoints, closedCustomerPoints, customerPointsResponse, membershipPointsOpen } from "@/lib/phase2/points";
import { getPointsSnapshotForUser } from "@/lib/phase2/store";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const session = await auth();
  const access = authorizeOwnPoints(session, request.nextUrl.searchParams.get("userId"));
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }
  if (!membershipPointsOpen()) {
    return NextResponse.json(closedCustomerPoints());
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }
  const snapshot = await getPointsSnapshotForUser(getPrisma(), access.userId, new Date());
  return NextResponse.json(customerPointsResponse({ open: true, snapshot }));
}
