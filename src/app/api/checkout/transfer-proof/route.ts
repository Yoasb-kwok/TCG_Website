import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth-server";
import { saveTransferProof } from "@/lib/phase2/store";
import { validateTransferProof } from "@/lib/phase2/transfer";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";

export async function POST(request: NextRequest) {
  const authCheck = await requireUser();
  if (!authCheck.ok) return authCheck.response;
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "請先設定 DATABASE_URL" }, { status: 503 });
  }

  const formData = await request.formData();
  const paymentId = String(formData.get("paymentId") ?? "").trim();
  const file = formData.get("file");
  if (!paymentId) return NextResponse.json({ error: "請提供 paymentId" }, { status: 400 });
  if (!file || !(file instanceof File)) {
    return NextResponse.json({ error: "請上傳轉帳憑證" }, { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const proof = validateTransferProof({
    declaredType: file.type,
    size: file.size,
    header: bytes.slice(0, 16),
  });
  if (!proof.ok) return NextResponse.json({ error: proof.error }, { status: 400 });

  const saved = await saveTransferProof(getPrisma(), {
    paymentId,
    userId: authCheck.session.user.id,
    bytes,
    contentType: proof.contentType,
    filename: file.name || "transfer-proof",
    now: new Date(),
  });
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: saved.status });
  return NextResponse.json({ ok: true, paymentId, contentType: proof.contentType });
}
