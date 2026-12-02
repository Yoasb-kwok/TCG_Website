-- POS special orders (訂貨／落訂) and outbound FIFO lots.
-- Additive only. Do not apply this migration to production, preview, or any
-- other live database until Boss accepts it. This pull request does not run it
-- and does not change DATABASE_URL, DATABASE_URL_UNPOOLED, CRON_SECRET, or any
-- Vercel environment variable.
--
-- Website pre-order columns (Order.kind, PreorderPhase, deposit rate) are not
-- altered. Existing ProductVariant.stock rows are not backfilled into lots.

-- CreateEnum
CREATE TYPE "PosSpecialOrderStatus" AS ENUM ('OPEN', 'DEPOSIT_HELD', 'READY', 'SETTLED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PosSpecialOrderPaymentPurpose" AS ENUM ('DEPOSIT', 'BALANCE');

-- CreateEnum
CREATE TYPE "InventoryLotSource" AS ENUM ('RECEIPT', 'BUYBACK', 'ADJUSTMENT', 'OPENING');

-- CreateEnum
CREATE TYPE "InventoryMoveReason" AS ENUM ('POS_SALE', 'SPECIAL_ORDER', 'ADJUSTMENT');

-- CreateTable
CREATE TABLE "PosSpecialOrder" (
    "id" TEXT NOT NULL,
    "status" "PosSpecialOrderStatus" NOT NULL DEFAULT 'OPEN',
    "userId" TEXT,
    "customerName" TEXT NOT NULL,
    "customerPhone" TEXT NOT NULL DEFAULT '',
    "pokemonId" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "merchandiseHkd" DOUBLE PRECISION NOT NULL,
    "depositRate" DOUBLE PRECISION,
    "depositHkd" DOUBLE PRECISION NOT NULL,
    "balanceHkd" DOUBLE PRECISION NOT NULL,
    "depositPaidHkd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "balancePaidHkd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "depositRefundHkd" DOUBLE PRECISION,
    "depositMethod" "PosPaymentMethod",
    "balanceMethod" "PosPaymentMethod",
    "depositPaidAt" TIMESTAMP(3),
    "readyAt" TIMESTAMP(3),
    "settledAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "allocateStock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PosSpecialOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosSpecialOrderItem" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "variantId" TEXT,
    "name" TEXT NOT NULL,
    "sku" TEXT,
    "quantity" INTEGER NOT NULL,
    "unitPrice" DOUBLE PRECISION NOT NULL,
    "sortIndex" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PosSpecialOrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PosSpecialOrderPayment" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "purpose" "PosSpecialOrderPaymentPurpose" NOT NULL,
    "method" "PosPaymentMethod" NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PosSpecialOrderPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryLot" (
    "id" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "remaining" INTEGER NOT NULL,
    "unitCost" DOUBLE PRECISION,
    "source" "InventoryLotSource" NOT NULL,
    "sourceId" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryLot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryAllocation" (
    "id" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "reason" "InventoryMoveReason" NOT NULL,
    "posSaleId" TEXT,
    "specialOrderId" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PosSpecialOrder_status_createdAt_idx" ON "PosSpecialOrder"("status", "createdAt");

-- CreateIndex
CREATE INDEX "PosSpecialOrder_userId_idx" ON "PosSpecialOrder"("userId");

-- CreateIndex
CREATE INDEX "PosSpecialOrder_customerPhone_idx" ON "PosSpecialOrder"("customerPhone");

-- CreateIndex
CREATE INDEX "PosSpecialOrderItem_orderId_sortIndex_idx" ON "PosSpecialOrderItem"("orderId", "sortIndex");

-- CreateIndex
CREATE INDEX "PosSpecialOrderItem_variantId_idx" ON "PosSpecialOrderItem"("variantId");

-- CreateIndex
CREATE INDEX "PosSpecialOrderPayment_orderId_createdAt_idx" ON "PosSpecialOrderPayment"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "InventoryLot_variantId_receivedAt_id_idx" ON "InventoryLot"("variantId", "receivedAt", "id");

-- CreateIndex
CREATE INDEX "InventoryLot_variantId_remaining_idx" ON "InventoryLot"("variantId", "remaining");

-- CreateIndex
CREATE INDEX "InventoryLot_source_sourceId_idx" ON "InventoryLot"("source", "sourceId");

-- CreateIndex
CREATE INDEX "InventoryAllocation_lotId_idx" ON "InventoryAllocation"("lotId");

-- CreateIndex
CREATE INDEX "InventoryAllocation_posSaleId_idx" ON "InventoryAllocation"("posSaleId");

-- CreateIndex
CREATE INDEX "InventoryAllocation_specialOrderId_idx" ON "InventoryAllocation"("specialOrderId");

-- AddForeignKey
ALTER TABLE "PosSpecialOrder" ADD CONSTRAINT "PosSpecialOrder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosSpecialOrderItem" ADD CONSTRAINT "PosSpecialOrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "PosSpecialOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosSpecialOrderItem" ADD CONSTRAINT "PosSpecialOrderItem_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PosSpecialOrderPayment" ADD CONSTRAINT "PosSpecialOrderPayment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "PosSpecialOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryLot" ADD CONSTRAINT "InventoryLot_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryAllocation" ADD CONSTRAINT "InventoryAllocation_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "InventoryLot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
