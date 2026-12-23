import assert from "node:assert/strict";
import test from "node:test";
import type { EmailMessage, EmailSender } from "./email";
import {
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_SECONDS,
  checkEmailOtp,
  consumeEmailOtp,
  generateOtpCode,
  hashOtpCode,
  memoryOtpStore,
  requestEmailOtp,
} from "./email-otp";

function fakeSender(sent: EmailMessage[] = []): EmailSender & { sent: EmailMessage[] } {
  const sender = (async (message: EmailMessage) => {
    sent.push(message);
    return { ok: true as const, id: "msg" };
  }) as EmailSender & { sent: EmailMessage[] };
  sender.sent = sent;
  return sender;
}

test("generateOtpCode always returns 6 digits", () => {
  for (let i = 0; i < 20; i += 1) {
    assert.match(generateOtpCode(), /^\d{6}$/);
  }
  assert.equal(generateOtpCode(() => 0), "000000");
  assert.equal(generateOtpCode(() => 9), "999999");
});

test("requestEmailOtp stores a hash, emails the code, and enforces the resend cooldown", async () => {
  const store = memoryOtpStore();
  const send = fakeSender();
  let now = new Date("2026-12-23T04:00:00.000Z");
  const deps = {
    store,
    send,
    brand: "測試店",
    now: () => now,
    generateCode: () => "123456",
    secret: "test-secret",
  };

  const first = await requestEmailOtp("player@example.com", "MEMBER_SIGNUP", deps);
  assert.equal(first.ok, true);
  assert.equal(store.rows.length, 1);
  assert.equal(store.rows[0].codeHash, hashOtpCode("player@example.com", "MEMBER_SIGNUP", "123456", "test-secret"));
  assert.equal(store.rows[0].codeHash.includes("123456"), false);
  assert.equal(send.sent.length, 1);
  assert.match(send.sent[0].text, /123456/);

  const tooSoon = await requestEmailOtp("player@example.com", "MEMBER_SIGNUP", deps);
  assert.equal(tooSoon.ok, false);
  if (!tooSoon.ok) {
    assert.equal(tooSoon.code, "OTP_COOLDOWN");
    assert.equal(tooSoon.retryAfterSeconds, OTP_RESEND_COOLDOWN_SECONDS);
  }

  now = new Date(now.getTime() + OTP_RESEND_COOLDOWN_SECONDS * 1000);
  const resent = await requestEmailOtp("player@example.com", "MEMBER_SIGNUP", {
    ...deps,
    generateCode: () => "654321",
  });
  assert.equal(resent.ok, true);
  assert.equal(store.rows.length, 2);
});

test("requestEmailOtp removes the stored code when sending fails", async () => {
  const store = memoryOtpStore();
  const result = await requestEmailOtp("player@example.com", "TOURNAMENT_SIGNUP", {
    store,
    send: async () => ({
      ok: false,
      error: "電郵服務尚未設定（缺少 RESEND_API_KEY 或 EMAIL_FROM），暫時無法發送電郵，請聯絡店舖。",
      status: 503,
      code: "EMAIL_NOT_CONFIGURED",
    }),
    brand: "測試店",
    generateCode: () => "123456",
    secret: "test-secret",
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.code, "EMAIL_NOT_CONFIGURED");
  assert.equal(store.rows.length, 0);
});

test("checkEmailOtp accepts the latest code, rejects mismatches, expiry, and reuse", async () => {
  const store = memoryOtpStore();
  let now = new Date("2026-12-23T04:00:00.000Z");
  await requestEmailOtp("player@example.com", "MEMBER_SIGNUP", {
    store,
    send: fakeSender(),
    brand: "測試店",
    now: () => now,
    generateCode: () => "123456",
    secret: "test-secret",
  });

  const mismatch = await checkEmailOtp("player@example.com", "MEMBER_SIGNUP", "000000", {
    store,
    now: () => now,
    secret: "test-secret",
  });
  assert.equal(mismatch.ok, false);
  if (!mismatch.ok) assert.equal(mismatch.code, "OTP_MISMATCH");
  assert.equal(store.rows[0].attempts, 1);

  const ok = await checkEmailOtp("player@example.com", "MEMBER_SIGNUP", "123456", {
    store,
    now: () => now,
    secret: "test-secret",
  });
  assert.equal(ok.ok, true);
  if (!ok.ok) return;
  assert.equal(await consumeEmailOtp(ok.otpId, { store, now: () => now }), true);

  const reused = await checkEmailOtp("player@example.com", "MEMBER_SIGNUP", "123456", {
    store,
    now: () => now,
    secret: "test-secret",
  });
  assert.equal(reused.ok, false);
  if (!reused.ok) assert.equal(reused.code, "OTP_NOT_FOUND");

  await requestEmailOtp("other@example.com", "MEMBER_SIGNUP", {
    store,
    send: fakeSender(),
    brand: "測試店",
    now: () => now,
    generateCode: () => "111111",
    secret: "test-secret",
  });
  now = new Date(now.getTime() + 11 * 60 * 1000);
  const expired = await checkEmailOtp("other@example.com", "MEMBER_SIGNUP", "111111", {
    store,
    now: () => now,
    secret: "test-secret",
  });
  assert.equal(expired.ok, false);
  if (!expired.ok) assert.equal(expired.code, "OTP_EXPIRED");
});

test("checkEmailOtp locks the code after too many wrong attempts", async () => {
  const store = memoryOtpStore();
  const now = new Date("2026-12-23T04:00:00.000Z");
  await requestEmailOtp("player@example.com", "MEMBER_SIGNUP", {
    store,
    send: fakeSender(),
    brand: "測試店",
    now: () => now,
    generateCode: () => "123456",
    secret: "test-secret",
  });
  for (let i = 0; i < OTP_MAX_ATTEMPTS; i += 1) {
    const wrong = await checkEmailOtp("player@example.com", "MEMBER_SIGNUP", "000000", {
      store,
      now: () => now,
      secret: "test-secret",
    });
    assert.equal(wrong.ok, false);
  }
  const locked = await checkEmailOtp("player@example.com", "MEMBER_SIGNUP", "123456", {
    store,
    now: () => now,
    secret: "test-secret",
  });
  assert.equal(locked.ok, false);
  if (!locked.ok) assert.equal(locked.code, "OTP_TOO_MANY_ATTEMPTS");
});
