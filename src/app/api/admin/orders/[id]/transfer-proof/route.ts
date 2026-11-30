import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth-server";
import { readTransferProof } from "@/lib/phase2/store";
import { proofDownloadName } from "@/lib/phase2/transfer";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authCheck = await requireUser();
  if (!authCheck.ok) return authCheck.response;
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }
  const paymentId = request.nextUrl.searchParams.get("paymentId")?.trim() ?? "";
  if (!paymentId) return NextResponse.json({ error: "請提供 paymentId" }, { status: 400 });
  const { id } = await params;
  const proof = await readTransferProof(getPrisma(), {
    orderId: id,
    paymentId,
    userId: authCheck.session.user.id,
    isAdmin: authCheck.session.user.role === "ADMIN",
  });
  if (!proof.ok) return NextResponse.json({ error: proof.error }, { status: proof.status });
  const filename = proofDownloadName(proof.filename, proof.contentType);
  return new NextResponse(Buffer.from(proof.bytes), {
    headers: {
      "Content-Type": proof.contentType,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
