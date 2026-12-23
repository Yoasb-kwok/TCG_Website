import assert from "node:assert/strict";
import test from "node:test";
import {
  hkDateKey,
  hkLocalInputToIso,
  isoToHkLocalInput,
  parseTournamentInput,
  splitTournamentsByTime,
  tournamentGameLabel,
  tournamentGameOptions,
} from "./admin-tournaments";
import type { StorefrontGameTheme } from "./storefront-games";

const theme = (slug: string, label: string, visible = true): StorefrontGameTheme => ({
  slug,
  label,
  subtitle: "",
  href: "",
  visible,
  pinned: false,
  showTypeLinks: false,
});

test("Hong Kong day boundaries are used, not UTC", () => {
  assert.equal(hkDateKey("2026-12-23T15:59:00Z"), "2026-12-23");
  assert.equal(hkDateKey("2026-12-23T16:00:00Z"), "2026-12-24");
});

test("datetime-local values round-trip as Hong Kong time", () => {
  assert.equal(hkLocalInputToIso("2026-12-27T12:30"), "2026-12-27T04:30:00.000Z");
  assert.equal(isoToHkLocalInput("2026-12-27T04:30:00.000Z"), "2026-12-27T12:30");
  assert.equal(hkLocalInputToIso("not a date"), null);
  assert.equal(isoToHkLocalInput(null), "");
});

test("split puts today and later in 即將舉行, earlier days in 過往賽事", () => {
  const now = new Date("2026-12-23T13:00:00Z"); // 21:00 HK
  const rows = [
    { id: "old", startsAt: "2026-10-17T06:00:00Z", status: "OPEN" },
    { id: "today-morning", startsAt: "2026-12-23T02:00:00Z", status: "OPEN" },
    { id: "later", startsAt: "2026-12-27T04:30:00Z", status: "OPEN" },
    { id: "soon", startsAt: "2026-12-24T06:00:00Z", status: "OPEN" },
    { id: "older", startsAt: "2026-10-10T06:00:00Z", status: "OPEN" },
  ];
  const { upcoming, past } = splitTournamentsByTime(rows, now);
  assert.deepEqual(upcoming.map((t) => t.id), ["today-morning", "soon", "later"]);
  assert.deepEqual(past.map((t) => t.id), ["old", "older"]);
});

test("status overrides: IN_PROGRESS stays upcoming, COMPLETED is past", () => {
  const now = new Date("2026-12-23T13:00:00Z");
  const { upcoming, past } = splitTournamentsByTime(
    [
      { id: "running", startsAt: "2026-12-22T06:00:00Z", status: "IN_PROGRESS" },
      { id: "done-early", startsAt: "2026-12-30T06:00:00Z", status: "COMPLETED" },
    ],
    now,
  );
  assert.deepEqual(upcoming.map((t) => t.id), ["running"]);
  assert.deepEqual(past.map((t) => t.id), ["done-early"]);
});

test("game options are the visible themes, keeping a hidden current value", () => {
  const themes = [theme("pokemon", "寶可夢"), theme("one-piece", "海賊王", false)];
  assert.deepEqual(tournamentGameOptions(themes), [{ slug: "pokemon", label: "寶可夢" }]);
  assert.deepEqual(tournamentGameOptions(themes, "one-piece"), [
    { slug: "pokemon", label: "寶可夢" },
    { slug: "one-piece", label: "海賊王（已隱藏）" },
  ]);
  assert.deepEqual(tournamentGameOptions(themes, "gone")[1], { slug: "gone", label: "gone" });
  assert.equal(tournamentGameLabel(themes, "one-piece"), "海賊王");
  assert.equal(tournamentGameLabel(themes, null), null);
});

test("tournament input is validated and normalised", () => {
  const ok = parseTournamentInput({
    title: "  週六標準賽 ",
    game: "Pokemon",
    maxPlayers: "16",
    entryFee: "50",
    location: "",
    startsAt: "2026-12-27T04:30:00.000Z",
    registrationDeadline: "2026-12-26T15:59:00.000Z",
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.data.title, "週六標準賽");
    assert.equal(ok.data.game, "pokemon");
    assert.equal(ok.data.maxPlayers, 16);
    assert.equal(ok.data.location, "門市");
    assert.equal(ok.data.prizePool, null);
  }

  const noGame = parseTournamentInput({
    title: "x",
    game: "",
    startsAt: "2026-12-27T04:30:00.000Z",
    registrationDeadline: "2026-12-27T04:30:00.000Z",
  });
  assert.equal(noGame.ok && noGame.data.game, null);

  assert.equal(parseTournamentInput({ title: "" }).ok, false);
  assert.equal(
    parseTournamentInput({
      title: "x",
      startsAt: "2026-12-27T04:30:00.000Z",
      registrationDeadline: "2026-12-28T04:30:00.000Z",
    }).ok,
    false,
  );
  assert.equal(
    parseTournamentInput({
      title: "x",
      maxPlayers: 0,
      startsAt: "2026-12-27T04:30:00.000Z",
      registrationDeadline: "2026-12-26T04:30:00.000Z",
    }).ok,
    false,
  );
});
