const HK_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Hong_Kong",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** YYYY-MM-DD in Hong Kong time, so string comparison orders calendar days. */
export function hongKongDateKey(date: Date | string): string {
  return HK_DATE.format(new Date(date));
}

interface Scheduled {
  startsAt: string | Date;
  status: string;
}

/**
 * Tournaments have no end time, so an event stays 即將舉行 for its whole Hong Kong
 * calendar day. COMPLETED is the only explicit ended state; IN_PROGRESS stays upcoming
 * even past midnight.
 */
export function isPastTournament(t: Scheduled, now: Date = new Date()): boolean {
  if (t.status === "COMPLETED") return true;
  if (t.status === "IN_PROGRESS") return false;
  return hongKongDateKey(t.startsAt) < hongKongDateKey(now);
}

/** 即將舉行 runs soonest first; 過往賽事 runs most recent first. */
export function splitTournamentsBySchedule<T extends Scheduled>(
  tournaments: T[],
  now: Date = new Date(),
): { upcoming: T[]; past: T[] } {
  const time = (t: T) => new Date(t.startsAt).getTime();
  const upcoming: T[] = [];
  const past: T[] = [];
  for (const t of tournaments) {
    (isPastTournament(t, now) ? past : upcoming).push(t);
  }
  upcoming.sort((a, b) => time(a) - time(b));
  past.sort((a, b) => time(b) - time(a));
  return { upcoming, past };
}
