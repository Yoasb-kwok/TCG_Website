import assert from "node:assert/strict";
import test from "node:test";
import { generateTemporaryPassword, TEMPORARY_PASSWORD_LENGTH } from "./temporary-password";

test("generateTemporaryPassword is 6 alphanumeric characters with letters and digits", () => {
  for (let i = 0; i < 50; i += 1) {
    const password = generateTemporaryPassword();
    assert.equal(password.length, TEMPORARY_PASSWORD_LENGTH);
    assert.match(password, /^[A-Za-z0-9]{6}$/);
    assert.match(password, /[A-Za-z]/);
    assert.match(password, /[0-9]/);
    assert.equal(/[01OolI]/.test(password), false);
  }
});

test("generateTemporaryPassword still mixes letters and digits with a stubbed RNG", () => {
  const password = generateTemporaryPassword(() => 0);
  assert.equal(password.length, 6);
  assert.match(password, /[A-Za-z]/);
  assert.match(password, /[0-9]/);
});
