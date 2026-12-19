import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import {
  deleteTaxonomyOption,
  materializeTaxonomyOption,
  updateTaxonomyOption,
} from "@/lib/taxonomy-db";
import {
  isFallbackTaxonomyId,
  parseTaxonomyKind,
  taxonomyErrorResponse,
} from "@/lib/taxonomy-mutations";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;

  const { id } = await params;
  const body = (await request.json()) as {
    label?: string;
    value?: string;
    parentValue?: string | null;
    cardSuffix?: string | null;
    active?: boolean;
    sortIndex?: number;
  };

  try {
    const option = isFallbackTaxonomyId(id)
      ? await materializeTaxonomyOption(id, body)
      : await updateTaxonomyOption(id, body);
    return NextResponse.json({ option });
  } catch (err) {
    const { status, error } = taxonomyErrorResponse(err, "更新失敗");
    return NextResponse.json({ error }, { status });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;

  const { id } = await params;

  try {
    const kind = parseTaxonomyKind(request.nextUrl.searchParams.get("kind"));
    await deleteTaxonomyOption(id, kind);
    return NextResponse.json({ ok: true, id });
  } catch (err) {
    const { status, error } = taxonomyErrorResponse(err, "刪除失敗");
    return NextResponse.json({ error }, { status });
  }
}
