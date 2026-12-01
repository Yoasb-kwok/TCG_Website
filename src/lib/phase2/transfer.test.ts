import assert from "node:assert/strict";
import test from "node:test";
import {
  canConfirmTransferPayment,
  shouldCancelUnpaidTransfer,
  TRANSFER_PROOF_MAX_BYTES,
  TRANSFER_UNPAID_TTL_MS,
  transferPayeeDetails,
  transferPaymentExpiresAt,
  validateTransferProof,
} from "./transfer";

const created = new Date("2026-11-01T00:00:00.000Z");

test("transfer payee details stay labelled placeholders when unset", () => {
  const payee = transferPayeeDetails({});
  assert.equal(payee.placeholder, true);
  assert.equal(payee.fpsId, "（待 Boss 提供 FPS ID）");
  assert.equal(payee.fpsPayeeName, "（待 Boss 提供收款人名稱）");
  assert.equal(payee.bankAccountName, "（待 Boss 提供戶口名稱）");
  assert.equal(payee.bankName, "（待 Boss 提供銀行）");
  assert.equal(payee.bankAccountNumber, "（待 Boss 提供戶口號碼）");
  assert.equal(payee.fpsId.includes("123456"), false);
});

test("transfer payee details use env values only when they are set", () => {
  const payee = transferPayeeDetails({
    FPS_ID: "FPS-PLACEHOLDER-FROM-ENV",
    FPS_PAYEE_NAME: "ENV NAME",
    BANK_ACCOUNT_NAME: "ENV ACCOUNT",
    BANK_NAME: "ENV BANK",
    BANK_ACCOUNT_NUMBER: "ENV-000",
  });
  assert.equal(payee.placeholder, false);
  assert.equal(payee.fpsId, "FPS-PLACEHOLDER-FROM-ENV");
  assert.equal(payee.bankAccountNumber, "ENV-000");
});

test("proof is required before a transfer can be confirmed", () => {
  assert.equal(
    canConfirmTransferPayment({ method: "TRANSFER", status: "PENDING", proofSubmittedAt: null }).ok,
    false,
  );
  assert.equal(
    canConfirmTransferPayment({
      method: "TRANSFER",
      status: "PENDING",
      proofSubmittedAt: new Date("2026-11-01T01:00:00.000Z"),
    }).ok,
    true,
  );
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0x00]);
  const pdf = new Uint8Array(Array.from("%PDF-1.4", (char) => char.charCodeAt(0)));
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d]);
  assert.equal(validateTransferProof({ declaredType: "image/jpeg", size: 4, header: jpeg }).ok, true);
  assert.equal(validateTransferProof({ declaredType: "image/jpg", size: 4, header: jpeg }).ok, true);
  assert.equal(validateTransferProof({ declaredType: "application/pdf", size: pdf.length, header: pdf }).ok, true);
  assert.equal(validateTransferProof({ declaredType: "image/png", size: png.length, header: png }).ok, true);
  assert.equal(validateTransferProof({ declaredType: "image/gif", size: 4, header: jpeg }).ok, false);
  assert.equal(validateTransferProof({ declaredType: "application/pdf", size: 4, header: jpeg }).ok, false);
  assert.equal(validateTransferProof({ declaredType: "image/jpeg", size: 0, header: jpeg }).ok, false);
  assert.equal(
    validateTransferProof({ declaredType: "image/jpeg", size: TRANSFER_PROOF_MAX_BYTES + 1, header: jpeg }).ok,
    false,
  );
});

test("an unpaid transfer cancels 24 hours after creation, and proof does not extend it", () => {
  const almost = new Date(created.getTime() + TRANSFER_UNPAID_TTL_MS - 1);
  const due = new Date(created.getTime() + TRANSFER_UNPAID_TTL_MS);
  assert.equal(transferPaymentExpiresAt(created).toISOString(), due.toISOString());
  const base = {
    method: "TRANSFER" as const,
    purpose: "STANDARD" as const,
    status: "PENDING" as const,
    createdAt: created,
  };
  assert.equal(shouldCancelUnpaidTransfer({ ...base, now: almost }), false);
  assert.equal(shouldCancelUnpaidTransfer({ ...base, now: due }), true);
  assert.equal(
    shouldCancelUnpaidTransfer({ ...base, now: due, proofSubmittedAt: new Date("2026-11-01T01:00:00.000Z") }),
    true,
  );
  assert.equal(shouldCancelUnpaidTransfer({ ...base, status: "PAID", now: due }), false);
  assert.equal(shouldCancelUnpaidTransfer({ ...base, method: "STRIPE", now: due }), false);
  assert.equal(shouldCancelUnpaidTransfer({ ...base, purpose: "BALANCE", now: due }), false);
  assert.equal(shouldCancelUnpaidTransfer({ ...base, purpose: "DEPOSIT", now: due }), true);
});
