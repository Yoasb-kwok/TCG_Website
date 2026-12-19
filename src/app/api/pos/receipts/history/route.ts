import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/http-json";
import { parseReceivingHistoryFilters, RECEIVING_PAGE_SIZE } from "@/lib/receiving-history";
import { listReceivingHistory } from "@/lib/receiving-history-store";

export async function GET(request: NextRequest) {
  const authCheck = await requireStaff();
  if (!authCheck.ok) return authCheck.response;
  const params = request.nextUrl.searchParams;
  const filters = parseReceivingHistoryFilters(params);
  const pageSize = Math.min(200, Math.max(1, Math.floor(Number(params.get("pageSize")) || RECEIVING_PAGE_SIZE)));
  const page = Math.max(1, Math.floor(Number(params.get("page")) || 1));
  try {
    const result = await listReceivingHistory(filters, params.get("all") === "1" ? { all: true } : { page, pageSize });
    return NextResponse.json(result);
  } catch {
    console.error("GET /api/pos/receipts/history failed");
    return NextResponse.json({ error: "未能讀取收貨紀錄", code: "INTERNAL" }, { status: 500 });
  }
}
