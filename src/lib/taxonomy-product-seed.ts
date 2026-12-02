/**
 * Series codes and rarities already stored on live single cards (2026-12-02).
 * Source of truth: unmerged PR #69. Values keep production case. This list is
 * not a migration and does not write TaxonomyOption rows.
 */
export const LIVE_SET_CODES = [
  "M1LF",
  "M1SF",
  "M2F",
  "M2a",
  "M2aF",
  "M3",
  "M3F",
  "M4F",
  "M5F",
  "M6",
  "M6F",
  "M6a",
  "M6aF",
  "MTL",
  "S8aF",
  "SV10F",
  "SV11BF",
  "SV11WF",
  "SV1VF",
  "SV5KF",
  "SV5MF",
  "SV5aF",
  "SV6F",
  "SV6aF",
  "SV7F",
  "SV7aF",
  "SV8F",
  "SV8aF",
  "SV9F",
  "SV9aF",
  "SVKF",
  "s1f",
  "s8b",
  "sv5a",
  "sv8a",
  "svM",
] as const;

export const LIVE_RARITIES = ["ACE", "AR", "RR", "SAR", "SR", "UR"] as const;
