import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  hongKongDateKey,
  isPastTournament,
  splitTournamentsBySchedule,
} from "./tournament-schedule";

const NOW = new Date("2026-12-23T05:12:00.000Z"); // 2026-12-23 13:12 HKT

const SHOP_LIST = [
  { title: "Regular Competition", startsAt: "2026-12-26T20:30:00.000Z", status: "OPEN" },
  { title: "新手友善賽", startsAt: "2026-10-24T06:00:00.000Z", status: "OPEN" },
  { title: "週六標準賽 #12", startsAt: "2026-10-17T06:00:00.000Z", status: "OPEN" },
];

test("the shop list splits into 即將舉行 and 過往賽事 by Hong Kong date", () => {
  const { upcoming, past } = splitTournamentsBySchedule(SHOP_LIST, NOW);
  assert.deepEqual(upcoming.map((t) => t.title), ["Regular Competition"]);
  assert.deepEqual(past.map((t) => t.title), ["新手友善賽", "週六標準賽 #12"]);
});

test("Hong Kong date keys use HKT, not UTC", () => {
  assert.equal(hongKongDateKey("2026-12-26T20:30:00.000Z"), "2026-12-27");
  assert.equal(hongKongDateKey("2026-12-22T15:59:00.000Z"), "2026-12-22");
  assert.equal(hongKongDateKey("2026-12-22T16:00:00.000Z"), "2026-12-23");
});

test("an event earlier today in Hong Kong is still upcoming", () => {
  const thisMorning = { startsAt: "2026-12-23T01:00:00.000Z", status: "OPEN" };
  assert.equal(isPastTournament(thisMorning, NOW), false);
  const lateYesterday = { startsAt: "2026-12-22T15:30:00.000Z", status: "OPEN" };
  assert.equal(isPastTournament(lateYesterday, NOW), true);
});

test("status overrides the date when it says the event has ended or is running", () => {
  assert.equal(
    isPastTournament({ startsAt: "2026-12-30T06:00:00.000Z", status: "COMPLETED" }, NOW),
    true,
  );
  assert.equal(
    isPastTournament({ startsAt: "2026-12-20T06:00:00.000Z", status: "IN_PROGRESS" }, NOW),
    false,
  );
});

test("upcoming runs soonest first and past runs most recent first", () => {
  const { upcoming, past } = splitTournamentsBySchedule(
    [
      { id: "far", startsAt: "2027-02-01T06:00:00.000Z", status: "OPEN" },
      { id: "old", startsAt: "2026-01-01T06:00:00.000Z", status: "OPEN" },
      { id: "soon", startsAt: "2026-12-24T06:00:00.000Z", status: "OPEN" },
      { id: "recent", startsAt: "2026-12-01T06:00:00.000Z", status: "OPEN" },
    ],
    NOW,
  );
  assert.deepEqual(upcoming.map((t) => t.id), ["soon", "far"]);
  assert.deepEqual(past.map((t) => t.id), ["recent", "old"]);
});

test("admin 店賽報名 shows 即將舉行 and 過往賽事 sections", () => {
  const admin = readFileSync(
    new URL("../app/admin/(panel)/tournaments/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(admin, /splitTournamentsBySchedule/);
  assert.match(admin, /即將舉行/);
  assert.match(admin, /過往賽事/);
});
