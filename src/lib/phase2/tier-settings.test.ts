import assert from "node:assert/strict";
import test from "node:test";
import {
  parseTierThresholdUpdate,
  resolveMembershipTier,
  thresholdsApply,
  tierSettingsView,
  UNSET_TIER_THRESHOLDS,
} from "./tier-settings";

test("thresholds start unset and do not assign a tier", () => {
  assert.deepEqual(UNSET_TIER_THRESHOLDS, { goldHkd: null, blackHkd: null, diamondHkd: null });
  assert.equal(thresholdsApply(UNSET_TIER_THRESHOLDS), false);
  assert.equal(resolveMembershipTier(100000, UNSET_TIER_THRESHOLDS), null);
  const view = tierSettingsView(UNSET_TIER_THRESHOLDS, { storageReady: true, persisted: false });
  assert.equal(view.tiersApply, false);
  assert.equal(view.partial, false);
  assert.equal(view.goldHkd, null);
  assert.deepEqual(view.tiers, ["金卡", "黑卡", "鑽石卡"]);
});

test("a partial threshold update is stored as given and still does not apply tiers", () => {
  const parsed = parseTierThresholdUpdate({ goldHkd: 1000, blackHkd: null, diamondHkd: null });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(thresholdsApply(parsed.thresholds), false);
  assert.equal(resolveMembershipTier(5000, parsed.thresholds), null);
  const view = tierSettingsView(parsed.thresholds, { storageReady: true, persisted: true });
  assert.equal(view.partial, true);
  assert.equal(view.tiersApply, false);
  assert.equal(view.blackHkd, null);
});

test("all three thresholds must be strictly increasing and have no invented default", () => {
  assert.equal(parseTierThresholdUpdate({ goldHkd: 300, blackHkd: 200, diamondHkd: 100 }).ok, false);
  assert.equal(parseTierThresholdUpdate({ goldHkd: 100, blackHkd: 100, diamondHkd: 200 }).ok, false);
  assert.equal(parseTierThresholdUpdate({ blackHkd: null, diamondHkd: null }).ok, false);
  assert.equal(parseTierThresholdUpdate({ goldHkd: 0, blackHkd: null, diamondHkd: null }).ok, false);
  assert.equal(parseTierThresholdUpdate({ goldHkd: "100", blackHkd: null, diamondHkd: null }).ok, false);
  assert.equal(parseTierThresholdUpdate({ goldHkd: null, blackHkd: null, diamondHkd: null, discountPercent: 10 }).ok, false);
  const parsed = parseTierThresholdUpdate({ goldHkd: 100.5, blackHkd: 200, diamondHkd: 300.25 });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(thresholdsApply(parsed.thresholds), true);
  assert.equal(resolveMembershipTier(100.5, parsed.thresholds), "金卡");
  assert.equal(resolveMembershipTier(100.49, parsed.thresholds), null);
  assert.equal(resolveMembershipTier(300.25, parsed.thresholds), "鑽石卡");
});
