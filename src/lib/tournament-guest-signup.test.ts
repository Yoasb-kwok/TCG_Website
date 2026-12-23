import assert from "node:assert/strict";
import test from "node:test";
import type { EmailMessage } from "./email";
import { memoryOtpStore, requestEmailOtp } from "./email-otp";
import {
  ACCOUNT_EXISTS_MESSAGE,
  registerGuestWithOtp,
  tournamentLoginUrl,
} from "./tournament-guest-signup";

const input = {
  playerName: "陳大文",
  email: "player@example.com",
  phone: "91234567",
  otp: "123456",
};

async function seededStore() {
  const store = memoryOtpStore();
  await requestEmailOtp("player@example.com", "TOURNAMENT_SIGNUP", {
    store,
    send: async () => ({ ok: true, id: "msg" }),
    brand: "測試店",
    generateCode: () => "123456",
    secret: "test-secret",
  });
  return store;
}

function registration() {
  return {
    id: "reg-1",
    slug: "shop-weekly",
    playerName: "陳大文",
    email: "player@example.com",
    phone: "91234567",
    createdAt: "2026-12-23T04:00:00.000Z",
  };
}

test("tournamentLoginUrl keeps the register page as the return URL", () => {
  assert.equal(
    tournamentLoginUrl("shop-weekly"),
    "/login?callbackUrl=%2Ftournaments%2Fshop-weekly%2Fregister",
  );
});

test("registerGuestWithOtp refuses an email that already has an account", async () => {
  const store = await seededStore();
  const result = await registerGuestWithOtp("shop-weekly", input, {
    otpStore: store,
    findUserByEmail: async () => ({ id: "u1" }),
    findTournament: async () => null,
    register: async () => {
      throw new Error("should not register");
    },
    createMember: async () => {
      throw new Error("should not create");
    },
    linkRegistration: async () => undefined,
    hashPassword: async (password) => password,
    generatePassword: () => "Ab3xY9",
    send: async () => ({ ok: true, id: "msg" }),
    brand: "測試店",
    loginUrl: "https://shop.example/login",
    formatStartsAt: (iso) => iso,
    otpSecret: "test-secret",
  });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 409);
    assert.equal(result.error, ACCOUNT_EXISTS_MESSAGE);
    assert.equal(result.code, "ACCOUNT_EXISTS");
    assert.equal(result.loginUrl, tournamentLoginUrl("shop-weekly"));
  }
});

test("registerGuestWithOtp registers, creates a member, and emails the one-time password", async () => {
  const store = await seededStore();
  const sent: EmailMessage[] = [];
  const created: { email: string; passwordHash: string }[] = [];
  const linked: string[] = [];
  const result = await registerGuestWithOtp("shop-weekly", input, {
    otpStore: store,
    findUserByEmail: async () => null,
    findTournament: async () => ({
      title: "週賽",
      startsAt: "2026-12-27T06:30:00.000Z",
      location: "門市",
    }),
    register: async () => ({ ok: true, registration: registration() }),
    createMember: async (data) => {
      created.push({ email: data.email, passwordHash: data.passwordHash });
      return { id: "u-new" };
    },
    linkRegistration: async (registrationId, userId) => {
      linked.push(`${registrationId}:${userId}`);
    },
    hashPassword: async (password) => `hash:${password}`,
    generatePassword: () => "Ab3xY9",
    send: async (message) => {
      sent.push(message);
      return { ok: true, id: "msg" };
    },
    brand: "測試店",
    loginUrl: "https://shop.example/login?callbackUrl=%2Faccount%2Fpassword",
    formatStartsAt: () => "2026年12月27日 下午2:30",
    otpSecret: "test-secret",
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.accountCreated, true);
  assert.equal(result.passwordEmailed, true);
  assert.equal(result.registration.userId, "u-new");
  assert.deepEqual(created, [{ email: "player@example.com", passwordHash: "hash:Ab3xY9" }]);
  assert.deepEqual(linked, ["reg-1:u-new"]);
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /一次性密碼：Ab3xY9/);
  assert.match(sent[0].text, /更改密碼/);
  assert.equal(store.rows[0].consumedAt instanceof Date, true);
});

test("registerGuestWithOtp keeps the seat when the welcome email fails, and reports that", async () => {
  const store = await seededStore();
  const result = await registerGuestWithOtp("shop-weekly", input, {
    otpStore: store,
    findUserByEmail: async () => null,
    findTournament: async () => ({
      title: "週賽",
      startsAt: "2026-12-27T06:30:00.000Z",
      location: "門市",
    }),
    register: async () => ({ ok: true, registration: registration() }),
    createMember: async () => ({ id: "u-new" }),
    linkRegistration: async () => undefined,
    hashPassword: async (password) => password,
    generatePassword: () => "Ab3xY9",
    send: async () => ({
      ok: false,
      error: "電郵發送失敗，請稍後再試。",
      status: 502,
      code: "EMAIL_SEND_FAILED",
    }),
    brand: "測試店",
    loginUrl: "https://shop.example/login",
    formatStartsAt: (iso) => iso,
    otpSecret: "test-secret",
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.accountCreated, true);
  assert.equal(result.passwordEmailed, false);
});

test("registerGuestWithOtp does not consume the OTP when the event is full", async () => {
  const store = await seededStore();
  const result = await registerGuestWithOtp("shop-weekly", input, {
    otpStore: store,
    findUserByEmail: async () => null,
    findTournament: async () => null,
    register: async () => ({ ok: false, error: "名額已滿", status: 400 }),
    createMember: async () => {
      throw new Error("should not create");
    },
    linkRegistration: async () => undefined,
    hashPassword: async (password) => password,
    generatePassword: () => "Ab3xY9",
    send: async () => ({ ok: true, id: "msg" }),
    brand: "測試店",
    loginUrl: "https://shop.example/login",
    formatStartsAt: (iso) => iso,
    otpSecret: "test-secret",
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.error, "名額已滿");
  assert.equal(store.rows[0].consumedAt, null);
});
