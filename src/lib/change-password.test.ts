import assert from "node:assert/strict";
import test from "node:test";
import { parseChangePassword } from "./change-password";

test("parseChangePassword accepts a matching new password", () => {
  const parsed = parseChangePassword({
    currentPassword: "oldpwd",
    newPassword: "newpwd",
    confirmPassword: "newpwd",
  });
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.deepEqual(parsed.value, { currentPassword: "oldpwd", newPassword: "newpwd" });
  }
});

test("parseChangePassword rejects a short, reused, or mismatched password", () => {
  const short = parseChangePassword({
    currentPassword: "oldpwd",
    newPassword: "123",
    confirmPassword: "123",
  });
  assert.equal(short.ok, false);
  if (!short.ok) assert.equal(short.fields.newPassword, "新密碼至少需要 6 個字元");

  const reused = parseChangePassword({
    currentPassword: "samepw",
    newPassword: "samepw",
    confirmPassword: "samepw",
  });
  assert.equal(reused.ok, false);
  if (!reused.ok) assert.equal(reused.fields.newPassword, "新密碼不可與目前密碼相同");

  const mismatch = parseChangePassword({
    currentPassword: "oldpwd",
    newPassword: "newpwd",
    confirmPassword: "other1",
  });
  assert.equal(mismatch.ok, false);
  if (!mismatch.ok) assert.equal(mismatch.fields.confirmPassword, "兩次輸入的新密碼不一致");
});
