import { NextResponse } from "next/server";
import { requireAdmin, requireUser } from "@/lib/auth-server";

export type ApiFailure = {
  ok: false;
  status: number;
  code: string;
  error: string;
};

export function apiError(status: number, code: string, error: string) {
  return NextResponse.json({ error, code }, { status });
}

export function failureResponse(result: ApiFailure) {
  return apiError(result.status, result.code, result.error);
}

export function databaseUnavailable(): ApiFailure {
  return { ok: false, status: 503, code: "DATABASE_UNAVAILABLE", error: "請先設定 DATABASE_URL" };
}

export async function requireStaff() {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) {
    const status = authCheck.response.status;
    if (status === 401) {
      return { ok: false as const, response: apiError(401, "UNAUTHENTICATED", "請先登入") };
    }
    return { ok: false as const, response: apiError(403, "FORBIDDEN", "拒絕存取 (403)") };
  }
  return { ok: true as const, session: authCheck.session };
}

export async function requireCustomer() {
  const authCheck = await requireUser();
  if (!authCheck.ok) {
    return { ok: false as const, response: apiError(401, "UNAUTHENTICATED", "請先登入") };
  }
  return { ok: true as const, session: authCheck.session };
}
