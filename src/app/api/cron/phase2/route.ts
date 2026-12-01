import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { runPhase2Maintenance } from "@/lib/phase2/store";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const left = Buffer.from(header);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

async function run(request: NextRequest) {
  if (!process.env.CRON_SECRET?.trim()) {
    return NextResponse.json({ ran: false, error: "CRON_SECRET 未設定，排程未執行" }, { status: 503 });
  }
  if (!authorized(request)) {
    return NextResponse.json({ error: "拒絕存取" }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ ran: false, error: "請先設定 DATABASE_URL" }, { status: 503 });
  }
  const result = await runPhase2Maintenance(getPrisma(), new Date());
  return NextResponse.json({ ran: true, result });
}

export async function GET(request: NextRequest) {
  return run(request);
}

export async function POST(request: NextRequest) {
  return run(request);
}
