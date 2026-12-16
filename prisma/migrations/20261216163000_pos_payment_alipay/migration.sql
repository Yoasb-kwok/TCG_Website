-- Staff-recorded POS tender. This does not add a storefront checkout gateway.
-- Included for review only; do not apply against production or preview from this change.
ALTER TYPE "PosPaymentMethod" ADD VALUE 'ALIPAY';
