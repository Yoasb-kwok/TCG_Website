import assert from "node:assert/strict";
import test from "node:test";
import { customerPrefill, isCustomerAccount, isStaffAccount } from "./customer-prefill";

const admin = { id: "u-admin", name: "商家管理員", email: "admin@trtcg.hk", role: "ADMIN" };
const member = { id: "u-1", name: " 陳大文 ", email: "player@example.com", role: "USER" };

test("customerPrefill never exposes the shop admin account", () => {
  assert.deepEqual(customerPrefill(admin), { name: null, email: null });
  assert.equal(isCustomerAccount(admin), false);
  assert.equal(isStaffAccount(admin), true);
});

test("customerPrefill treats unknown or missing roles as staff, not customers", () => {
  const staff = { ...admin, role: "STAFF" };
  assert.deepEqual(customerPrefill(staff), { name: null, email: null });
  assert.equal(isStaffAccount(staff), true);
  assert.deepEqual(customerPrefill({ ...member, role: undefined }), { name: null, email: null });
});

test("customerPrefill keeps a member's own details", () => {
  assert.deepEqual(customerPrefill(member), { name: "陳大文", email: "player@example.com" });
  assert.equal(isCustomerAccount(member), true);
  assert.equal(isStaffAccount(member), false);
});

test("guests get empty inputs and are neither customer nor staff", () => {
  for (const guest of [null, undefined, {}]) {
    assert.deepEqual(customerPrefill(guest), { name: null, email: null });
    assert.equal(isCustomerAccount(guest), false);
    assert.equal(isStaffAccount(guest), false);
  }
});
