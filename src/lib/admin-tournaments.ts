import { normalizeGameSlug, type StorefrontGameTheme } from "@/lib/storefront-games";

export const TOURNAMENT_TIME_ZONE = "Asia/Hong_Kong";
const HK_OFFSET = "+08:00";

const GAME_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/;
const LOCAL_INPUT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

const hkDateParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: TOURNAMENT_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function hkParts(date: Date): Record<string, string> {
  return Object.fromEntries(hkDateParts.formatToParts(date).map((part) => [part.type, part.value]));
}

/** Hong Kong calendar day as YYYY-MM-DD. */
export function hkDateKey(date: Date | string): string {
  const p = hkParts(new Date(date));
  return `${p.year}-${p.month}-${p.day}`;
}

/** `<input type="datetime-local">` value, read as Hong Kong time, to an ISO string. */
export function hkLocalInputToIso(value: string): string | null {
  if (!LOCAL_INPUT_PATTERN.test(value)) return null;
  const date = new Date(`${value}:00${HK_OFFSET}`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Stored time to a `datetime-local` value shown in Hong Kong time. */
export function isoToHkLocalInput(value: Date | string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const p = hkParts(date);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

interface SplittableTournament {
  startsAt: string | Date;
  status: string;
}

/**
 * 過往賽事: marked COMPLETED, or held on an earlier Hong Kong day and not
 * IN_PROGRESS. Events have no end time, so anything later today counts as
 * 即將舉行 until the day is over. Upcoming runs soonest first, past newest first.
 */
export function splitTournamentsByTime<T extends SplittableTournament>(
  tournaments: readonly T[],
  now: Date = new Date(),
): { upcoming: T[]; past: T[] } {
  const today = hkDateKey(now);
  const upcoming: T[] = [];
  const past: T[] = [];
  for (const tournament of tournaments) {
    const ended =
      tournament.status === "COMPLETED" ||
      (tournament.status !== "IN_PROGRESS" && hkDateKey(tournament.startsAt) < today);
    (ended ? past : upcoming).push(tournament);
  }
  const time = (t: T) => new Date(t.startsAt).getTime();
  upcoming.sort((a, b) => time(a) - time(b));
  past.sort((a, b) => time(b) - time(a));
  return { upcoming, past };
}

export interface TournamentGameOption {
  slug: string;
  label: string;
}

/**
 * The merchant's visible 遊戲主題. A hidden or removed theme still saved on
 * the tournament stays selectable so editing does not silently clear it.
 */
export function tournamentGameOptions(
  themes: readonly StorefrontGameTheme[],
  current?: string | null,
): TournamentGameOption[] {
  const options = themes
    .filter((theme) => theme.visible)
    .map((theme) => ({ slug: theme.slug, label: theme.label }));
  const key = current ? normalizeGameSlug(current) : "";
  if (key && !options.some((option) => option.slug === key)) {
    const theme = themes.find((row) => row.slug === key);
    options.push({ slug: key, label: theme ? `${theme.label}（已隱藏）` : key });
  }
  return options;
}

export function tournamentGameLabel(
  themes: readonly StorefrontGameTheme[],
  slug: string | null | undefined,
): string | null {
  const key = slug ? normalizeGameSlug(slug) : "";
  if (!key) return null;
  return themes.find((theme) => theme.slug === key)?.label ?? key;
}

const TOURNAMENT_STATUSES = ["DRAFT", "OPEN", "FULL", "IN_PROGRESS", "COMPLETED", "CANCELLED"] as const;
export type TournamentStatusValue = (typeof TOURNAMENT_STATUSES)[number];

export function isTournamentStatus(value: unknown): value is TournamentStatusValue {
  return TOURNAMENT_STATUSES.includes(value as TournamentStatusValue);
}

export interface TournamentInput {
  title: string;
  description: string | null;
  game: string | null;
  format: string;
  maxPlayers: number;
  entryFee: number;
  prizePool: string | null;
  location: string;
  startsAt: Date;
  registrationDeadline: Date;
}

export type ParsedTournamentInput =
  | { ok: true; data: TournamentInput }
  | { ok: false; error: string };

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function date(value: unknown): Date | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Create and edit share these rules. */
export function parseTournamentInput(input: unknown): ParsedTournamentInput {
  const row = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;

  const title = text(row.title);
  if (!title) return { ok: false, error: "請輸入賽事名稱" };
  if (title.length > 100) return { ok: false, error: "賽事名稱太長（最多 100 字）" };

  const gameText = text(row.game);
  const game = gameText ? normalizeGameSlug(gameText) : null;
  if (game && !GAME_SLUG_PATTERN.test(game)) return { ok: false, error: "遊戲類型不正確" };

  const maxPlayers = Number(row.maxPlayers ?? 32);
  if (!Number.isInteger(maxPlayers) || maxPlayers < 1 || maxPlayers > 1000) {
    return { ok: false, error: "名額必須是 1 至 1000 的整數" };
  }

  const entryFee = Number(row.entryFee ?? 0);
  if (!Number.isFinite(entryFee) || entryFee < 0) {
    return { ok: false, error: "報名費不能是負數" };
  }

  const startsAt = date(row.startsAt);
  if (!startsAt) return { ok: false, error: "請輸入比賽時間" };
  const registrationDeadline = date(row.registrationDeadline);
  if (!registrationDeadline) return { ok: false, error: "請輸入報名截止時間" };
  if (registrationDeadline.getTime() > startsAt.getTime()) {
    return { ok: false, error: "報名截止時間不能遲於比賽時間" };
  }

  return {
    ok: true,
    data: {
      title,
      description: text(row.description) || null,
      game,
      format: text(row.format) || "Standard",
      maxPlayers,
      entryFee,
      prizePool: text(row.prizePool) || null,
      location: text(row.location) || "門市",
      startsAt,
      registrationDeadline,
    },
  };
}
