export const TRANSFER_UNPAID_TTL_MS = 24 * 60 * 60 * 1000;
export const TRANSFER_PROOF_MAX_BYTES = 5 * 1024 * 1024;

export const TRANSFER_PROOF_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export type TransferProofType = (typeof TRANSFER_PROOF_TYPES)[number];

export type TransferPurpose = "STANDARD" | "DEPOSIT" | "BALANCE";

const PLACEHOLDER_FPS_ID = "（待 Boss 提供 FPS ID）";
const PLACEHOLDER_FPS_PAYEE_NAME = "（待 Boss 提供收款人名稱）";
const PLACEHOLDER_BANK_ACCOUNT_NAME = "（待 Boss 提供戶口名稱）";
const PLACEHOLDER_BANK_NAME = "（待 Boss 提供銀行）";
const PLACEHOLDER_BANK_ACCOUNT_NUMBER = "（待 Boss 提供戶口號碼）";

export type TransferPayee = {
  fpsId: string;
  fpsPayeeName: string;
  bankAccountName: string;
  bankName: string;
  bankAccountNumber: string;
  /** True when any field is still the labelled placeholder. */
  placeholder: boolean;
};

function blankToPlaceholder(value: string | undefined, placeholder: string): string {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : placeholder;
}

/**
 * FPS / bank payee details. Unset env vars stay clearly labelled placeholders.
 * This module does not invent an FPS ID or a bank account.
 */
export function transferPayeeDetails(env: {
  FPS_ID?: string;
  FPS_PAYEE_NAME?: string;
  BANK_ACCOUNT_NAME?: string;
  BANK_NAME?: string;
  BANK_ACCOUNT_NUMBER?: string;
} = {}): TransferPayee {
  const fpsId = blankToPlaceholder(env.FPS_ID, PLACEHOLDER_FPS_ID);
  const fpsPayeeName = blankToPlaceholder(env.FPS_PAYEE_NAME, PLACEHOLDER_FPS_PAYEE_NAME);
  const bankAccountName = blankToPlaceholder(env.BANK_ACCOUNT_NAME, PLACEHOLDER_BANK_ACCOUNT_NAME);
  const bankName = blankToPlaceholder(env.BANK_NAME, PLACEHOLDER_BANK_NAME);
  const bankAccountNumber = blankToPlaceholder(env.BANK_ACCOUNT_NUMBER, PLACEHOLDER_BANK_ACCOUNT_NUMBER);
  const placeholder = [fpsId, fpsPayeeName, bankAccountName, bankName, bankAccountNumber].some((value) =>
    value.startsWith("（待 Boss"),
  );
  return { fpsId, fpsPayeeName, bankAccountName, bankName, bankAccountNumber, placeholder };
}

export function transferPayeeFromProcess(): TransferPayee {
  return transferPayeeDetails({
    FPS_ID: process.env.FPS_ID,
    FPS_PAYEE_NAME: process.env.FPS_PAYEE_NAME,
    BANK_ACCOUNT_NAME: process.env.BANK_ACCOUNT_NAME,
    BANK_NAME: process.env.BANK_NAME,
    BANK_ACCOUNT_NUMBER: process.env.BANK_ACCOUNT_NUMBER,
  });
}

export function transferPaymentExpiresAt(createdAt: Date): Date {
  return new Date(createdAt.getTime() + TRANSFER_UNPAID_TTL_MS);
}

/**
 * Unpaid FPS/bank orders cancel 24 hours after creation.
 * Uploading proof does not extend the clock. Balance payments use the 14-day
 * pre-order window instead, so they are never cancelled by this rule.
 */
export function shouldCancelUnpaidTransfer(input: {
  method: "STRIPE" | "TRANSFER";
  purpose: TransferPurpose;
  status: "PENDING" | "PAID" | "CANCELLED";
  createdAt: Date;
  now: Date;
  proofSubmittedAt?: Date | null;
}): boolean {
  if (input.method !== "TRANSFER") return false;
  if (input.purpose === "BALANCE") return false;
  if (input.status !== "PENDING") return false;
  return input.now.getTime() - input.createdAt.getTime() >= TRANSFER_UNPAID_TTL_MS;
}

export function canConfirmTransferPayment(payment: {
  method: "STRIPE" | "TRANSFER";
  status: "PENDING" | "PAID" | "CANCELLED";
  proofSubmittedAt: Date | null;
}): { ok: true } | { ok: false; error: string } {
  if (payment.method !== "TRANSFER") return { ok: false, error: "這不是轉帳付款" };
  if (payment.status !== "PENDING") return { ok: false, error: "此付款已處理" };
  if (!payment.proofSubmittedAt) return { ok: false, error: "請先上傳轉帳憑證" };
  return { ok: true };
}

function startsWith(header: Uint8Array, bytes: number[]): boolean {
  if (header.length < bytes.length) return false;
  return bytes.every((byte, index) => header[index] === byte);
}

export function sniffTransferProof(
  header: Uint8Array,
): TransferProofType | null {
  if (startsWith(header, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(header, [0x89, 0x50, 0x4e, 0x47])) return "image/png";
  if (header.length >= 5) {
    const prefix = String.fromCharCode(...header.slice(0, 5));
    if (prefix === "%PDF-") return "application/pdf";
  }
  if (header.length >= 12) {
    const riff = String.fromCharCode(...header.slice(0, 4));
    const webp = String.fromCharCode(...header.slice(8, 12));
    if (riff === "RIFF" && webp === "WEBP") return "image/webp";
  }
  return null;
}

function normalizeDeclaredType(value: string): string {
  const type = value.split(";")[0]?.trim().toLowerCase() ?? "";
  if (type === "image/jpg" || type === "image/pjpeg") return "image/jpeg";
  return type;
}

export function validateTransferProof(input: {
  declaredType: string;
  size: number;
  header: Uint8Array;
}): { ok: true; contentType: TransferProofType } | { ok: false; error: string } {
  if (!Number.isFinite(input.size) || input.size <= 0) {
    return { ok: false, error: "請上傳轉帳憑證" };
  }
  if (input.size > TRANSFER_PROOF_MAX_BYTES) {
    return { ok: false, error: "轉帳憑證不得超過 5MB" };
  }
  const sniffed = sniffTransferProof(input.header);
  const declared = normalizeDeclaredType(input.declaredType);
  if (!sniffed || declared !== sniffed) {
    return { ok: false, error: "只接受 JPG、PNG、WebP 或 PDF 轉帳憑證" };
  }
  return { ok: true, contentType: sniffed };
}

export function proofExtension(contentType: TransferProofType): string {
  if (contentType === "image/png") return "png";
  if (contentType === "image/webp") return "webp";
  if (contentType === "application/pdf") return "pdf";
  return "jpg";
}

export function proofDownloadName(filename: string | null | undefined, contentType: string): string {
  const ext = proofExtension(
    contentType === "image/png" || contentType === "image/webp" || contentType === "application/pdf"
      ? contentType
      : "image/jpeg",
  );
  const cleaned = (filename ?? "")
    .replace(/[^A-Za-z0-9._-]/g, "")
    .slice(0, 80);
  if (!cleaned) return `transfer-proof.${ext}`;
  return cleaned.includes(".") ? cleaned : `${cleaned}.${ext}`;
}
