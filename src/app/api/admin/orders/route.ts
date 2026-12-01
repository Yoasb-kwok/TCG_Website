import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import { getPrisma, isDatabaseConfigured } from "@/lib/prisma";
import type { OrderKind, OrderStatus, PaymentMethod, Prisma } from "@/generated/prisma/client";

export async function GET(request: NextRequest) {
  const authCheck = await requireAdmin();
  if (!authCheck.ok) return authCheck.response;

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ orders: [], total: 0 });
  }

  const status = request.nextUrl.searchParams.get("status");
  const kind = request.nextUrl.searchParams.get("kind");
  const paymentMethod = request.nextUrl.searchParams.get("paymentMethod");
  const page = Number(request.nextUrl.searchParams.get("page") ?? "1");
  const pageSize = 30;
  const statuses: OrderStatus[] = ["PENDING", "PAID", "SHIPPED", "COMPLETED", "CANCELLED"];
  const where: Prisma.OrderWhereInput = {};
  if (status && statuses.includes(status as OrderStatus)) where.status = status as OrderStatus;
  if (kind === "PREORDER" || kind === "STANDARD") where.kind = kind as OrderKind;
  if (paymentMethod === "TRANSFER" || paymentMethod === "STRIPE") where.paymentMethod = paymentMethod as PaymentMethod;

  const prisma = getPrisma();
  try {
    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        include: {
          items: {
            include: {
              variant: {
                include: { product: { include: { images: { take: 1 } } } },
              },
            },
          },
          payments: {
            select: {
              id: true,
              purpose: true,
              method: true,
              status: true,
              amount: true,
              proofFilename: true,
              proofContentType: true,
              proofSubmittedAt: true,
              paidAt: true,
              createdAt: true,
            },
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.order.count({ where }),
    ]);

    return NextResponse.json({ orders, total, page, totalPages: Math.ceil(total / pageSize) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "無法讀取訂單";
    return NextResponse.json({ error: message, orders: [], total: 0 }, { status: 500 });
  }
}
