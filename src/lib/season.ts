import { PROVING_GROUNDS, SEASON_ONE_STARTS_AT } from "@config/game";
import { roman } from "@/lib/roman";

/**
 * The one source of truth for the season the site shows (header, war strip, Chronicle, map
 * cartouche, capture, ranking, home). Until Season I is dated in config/game.ts
 * (SEASON_ONE_STARTS_AT) and that hour has come, it is Season 0, "The Proving Grounds" (the demo
 * season), and the war has not begun, whatever season row the database holds.
 */
export interface ShownSeason {
  number: number;
  name: string;
  /** the war is open: its start is real and the Knell countdown means something */
  open: boolean;
  startsAt: number;
  endsAt: number;
}

/** Season I's start (epoch ms), or null while the config leaves it empty. */
export function seasonOneStart(): number | null {
  if (!SEASON_ONE_STARTS_AT) return null;
  const t = Date.parse(SEASON_ONE_STARTS_AT);
  return Number.isFinite(t) ? t : null;
}

/** Season I has begun (the token is live and the war is on). */
export function isLaunched(now = Date.now()): boolean {
  const t = seasonOneStart();
  return t !== null && now >= t;
}

export function shownSeason<T extends { number: number; name: string }>(s: T, now = Date.now()): T & { open: boolean } {
  if (!isLaunched(now) || s.number < 1)
    return { ...s, number: PROVING_GROUNDS.number, name: PROVING_GROUNDS.name, open: false };
  return { ...s, open: true };
}

/** "Season 0", "Season IV". */
export const seasonLabel = (n: number) => `Season ${roman(n)}`;

/** The label of an archived season: Season 0 is the demo season. */
export const archiveSeasonLabel = (n: number) => (n === 0 ? "Season 0 · Demo season" : seasonLabel(n));
