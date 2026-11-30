-- Phase 2 (points ledger, FPS/bank transfer, pre-order).
-- Additive only. Do not apply this migration to production, preview, or any
-- other live database until the PM says Boss accepted. Applying it is a
-- separate operational step; this pull request does not run it.

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('STRIPE', 'TRANSFER');

-- CreateEnum
CREATE TYPE "OrderKind" AS ENUM ('STANDARD', 'PREORDER');

-- CreateEnum
CREATE TYPE "PreorderPhase" AS ENUM (
  'DEPOSIT_UNPAID',
  'DEPOSIT_PAID',
  'UNALLOCATED_REFUNDED',
  'ARRIVED',
  'BALANCE_OVERDUE',
  'BALANCE_PAID',
  'COMPLETED',
  'FORFEITED',
  'CANCELLED'
);

-- CreateEnum
CREATE TYPE "PaymentPurpose" AS ENUM ('STANDARD', 'DEPOSIT', 'BALANCE');

-- CreateEnum
CREATE TYPE "PaymentRecordStatus" AS ENUM ('PENDING', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PointsEntryType" AS ENUM ('EARN', 'CLAWBACK', 'EXPIRE', 'ADJUST');

-- CreateEnum
CREATE TYPE "OrderRefundKind" AS ENUM ('MERCHANDISE', 'UNALLOCATED_DEPOSIT');

-- AlterTable
ALTER TABLE "ProductVariant"
ADD COLUMN "designatedSale" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "isPreorder" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Order"
ADD COLUMN "kind" "OrderKind" NOT NULL DEFAULT 'STANDARD',
ADD COLUMN "paymentMethod" "PaymentMethod" NOT NULL DEFAULT 'STRIPE',
ADD COLUMN "shippingFee" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN "proxyFee" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN "depositRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN "depositAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN "balanceAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN "preorderPhase" "PreorderPhase",
ADD COLUMN "depositPaidAt" TIMESTAMP(3),
ADD COLUMN "balancePaidAt" TIMESTAMP(3),
ADD COLUMN "allocatedAt" TIMESTAMP(3),
ADD COLUMN "arrivalNoticeAt" TIMESTAMP(3),
ADD COLUMN "balanceDueAt" TIMESTAMP(3),
ADD COLUMN "forfeitDueAt" TIMESTAMP(3),
ADD COLUMN "lastContactAt" TIMESTAMP(3),
ADD COLUMN "forfeitedAt" TIMESTAMP(3),
ADD COLUMN "depositRefundedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "OrderItem"
ADD COLUMN "designatedSale" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "OrderPayment" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "purpose" "PaymentPurpose" NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "status" "PaymentRecordStatus" NOT NULL DEFAULT 'PENDING',
    "amount" DOUBLE PRECISION NOT NULL,
    "stripeSessionId" TEXT,
    "proofData" BYTEA,
    "proofContentType" TEXT,
    "proofFilename" TEXT,
    "proofSubmittedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderRefund" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "kind" "OrderRefundKind" NOT NULL,
    "amountHkd" DOUBLE PRECISION NOT NULL,
    "eligibleHkd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "pointsClawedBack" INTEGER NOT NULL DEFAULT 0,
    "pointsShortfall" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderRefund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PointsLedgerEntry" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "PointsEntryType" NOT NULL,
    "delta" INTEGER NOT NULL,
    "eligibleHkd" DOUBLE PRECISION,
    "orderId" TEXT,
    "refundId" TEXT,
    "note" TEXT,
    "expiresOn" DATE,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PointsLedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrderPayment_stripeSessionId_key" ON "OrderPayment"("stripeSessionId");

-- CreateIndex
CREATE INDEX "OrderPayment_orderId_purpose_idx" ON "OrderPayment"("orderId", "purpose");

-- CreateIndex
CREATE INDEX "OrderPayment_method_status_createdAt_idx" ON "OrderPayment"("method", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OrderRefund_idempotencyKey_key" ON "OrderRefund"("idempotencyKey");

-- CreateIndex
CREATE INDEX "OrderRefund_orderId_idx" ON "OrderRefund"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "PointsLedgerEntry_idempotencyKey_key" ON "PointsLedgerEntry"("idempotencyKey");

-- CreateIndex
CREATE INDEX "PointsLedgerEntry_userId_createdAt_idx" ON "PointsLedgerEntry"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "PointsLedgerEntry_orderId_idx" ON "PointsLedgerEntry"("orderId");

-- CreateIndex
CREATE INDEX "Order_kind_preorderPhase_idx" ON "Order"("kind", "preorderPhase");

-- CreateIndex
CREATE INDEX "Order_paymentMethod_status_createdAt_idx" ON "Order"("paymentMethod", "status", "createdAt");

-- AddForeignKey
ALTER TABLE "OrderPayment" ADD CONSTRAINT "OrderPayment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderRefund" ADD CONSTRAINT "OrderRefund_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PointsLedgerEntry" ADD CONSTRAINT "PointsLedgerEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PointsLedgerEntry" ADD CONSTRAINT "PointsLedgerEntry_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Preserve existing cached balances as the opening ledger row.
-- Users with 0 points get no row. This does not change User.points.
INSERT INTO "PointsLedgerEntry" (
    "id",
    "userId",
    "type",
    "delta",
    "note",
    "idempotencyKey",
    "createdAt"
)
SELECT
    gen_random_uuid()::text,
    "id",
    'ADJUST',
    "points",
    'phase2 opening balance from User.points',
    'opening:' || "id",
    CURRENT_TIMESTAMP
FROM "User"
WHERE "points" <> 0;
