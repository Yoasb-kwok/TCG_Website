import { NextRequest, NextResponse } from "next/server";
import { apiError, failureResponse, requireStaff } from "@/lib/http-json";
import { parseLotEdit } from "@/lib/inventory/lot-edit";
import { deleteInventoryLot, editInventoryLot } from "@/lib/inventory/store";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: Params) {
  const authCheck = await requireStaff();
  if (!authCheck.ok) return authCheck.response;
  const id = (await params).id?.trim() ?? "";
  if (!id) return apiError(400, "VALIDATION", "請提供進貨紀錄編號");
  const parsed = parseLotEdit(await request.json().catch(() => null));
  if (!parsed.ok) return failureResponse(parsed);
  try {
    const result = await editInventoryLot(id, parsed.value);
    if (!result.ok) return failureResponse(result);
    return NextResponse.json(result);
  } catch {
    console.error("PATCH /api/pos/inventory/lots/[id] failed");
    return NextResponse.json({ error: "未能更新進貨紀錄，請稍後再試", code: "INTERNAL" }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, { params }: Params) {
  const authCheck = await requireStaff();
  if (!authCheck.ok) return authCheck.response;
  const id = (await params).id?.trim() ?? "";
  if (!id) return apiError(400, "VALIDATION", "請提供進貨紀錄編號");
  try {
    const result = await deleteInventoryLot(id);
    if (!result.ok) return failureResponse(result);
    return NextResponse.json(result);
  } catch {
    console.error("DELETE /api/pos/inventory/lots/[id] failed");
    return NextResponse.json({ error: "未能刪除進貨紀錄，請稍後再試", code: "INTERNAL" }, { status: 500 });
  }
}
