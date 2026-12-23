import assert from "node:assert/strict";
import test from "node:test";
import { hashOtpCode, memoryOtpStore, requestEmailOtp } from "./email-otp";
import { completeMemberSignup } from "./member-signup";

const body = {
  email: "Player@Example.com",
  password: "secret1",
  confirmPassword: "secret1",
  otp: "123456",
  name: "陳大文",
  phone: "91234567",
  pokemonId: "1234-5678",
};

async function seededStore() {
  const store = memoryOtpStore();
  await requestEmailOtp("player@example.com", "MEMBER_SIGNUP", {
    store,
    send: async () => ({ ok: true, id: "msg" }),
    brand: "測試店",
    generateCode: () => "123456",
    secret: "test-secret",
  });
  return store;
}

test("completeMemberSignup creates the member after a matching confirm password and OTP", async () => {
  const store = await seededStore();
  const created: unknown[] = [];
  const result = await completeMemberSignup(body, {
    otpStore: store,
    findUserByEmail: async () => null,
    createUser: async (data) => {
      created.push(data);
      return { id: "u1", role: "USER", ...data };
    },
    hashPassword: async (password) => `hash:${password}`,
    otpSecret: "test-secret",
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.user.email, "player@example.com");
  assert.equal(created.length, 1);
  assert.equal(store.rows[0].consumedAt instanceof Date, true);
  assert.equal(
    store.rows[0].codeHash,
    hashOtpCode("player@example.com", "MEMBER_SIGNUP", "123456", "test-secret"),
  );
});

test("completeMemberSignup rejects a mismatched confirm password before checking the OTP", async () => {
  const store = await seededStore();
  const result = await completeMemberSignup(
    { ...body, confirmPassword: "other1" },
    {
      otpStore: store,
      findUserByEmail: async () => null,
      createUser: async () => {
        throw new Error("should not create");
      },
      hashPassword: async (password) => password,
      otpSecret: "test-secret",
    },
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.error, "兩次輸入的密碼不一致");
  assert.equal(store.rows[0].consumedAt, null);
});

test("completeMemberSignup rejects a wrong OTP and an already registered email", async () => {
  const store = await seededStore();
  const wrong = await completeMemberSignup(
    { ...body, otp: "000000" },
    {
      otpStore: store,
      findUserByEmail: async () => null,
      createUser: async () => {
        throw new Error("should not create");
      },
      hashPassword: async (password) => password,
      otpSecret: "test-secret",
    },
  );
  assert.equal(wrong.ok, false);
  if (!wrong.ok) assert.equal(wrong.code, "OTP_MISMATCH");

  const taken = await completeMemberSignup(body, {
    otpStore: store,
    findUserByEmail: async () => ({ id: "existing" }),
    createUser: async () => {
      throw new Error("should not create");
    },
    hashPassword: async (password) => password,
    otpSecret: "test-secret",
  });
  assert.equal(taken.ok, false);
  if (!taken.ok) {
    assert.equal(taken.status, 409);
    assert.equal(taken.error, "此電郵已被註冊");
  }
});
