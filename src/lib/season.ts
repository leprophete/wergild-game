import { LAUNCHED, PROVING_GROUNDS } from "@config/game";
import { roman } from "@/lib/roman";

/**
 * The one source of truth for the season the site shows (header, war strip, Chronicle, map
 * cartouche, capture, ranking, home). Before launch (config LAUNCHED = false) it is Season 0,
 * "The Proving Grounds", and the war has not begun, whatever season row the database holds.
 */
export interface ShownSeason {
  number: number;
  name: string;
  /** the war is open: its start is real and the Knell countdown means something */
  open: boolean;
  startsAt: number;
  endsAt: number;
}

export function shownSeason<T extends { number: number; name: string }>(s: T): T & { open: boolean } {
  if (!LAUNCHED) return { ...s, number: PROVING_GROUNDS.number, name: PROVING_GROUNDS.name, open: false };
  return { ...s, open: true };
}

/** "Season 0", "Season IV". */
export const seasonLabel = (n: number) => `Season ${roman(n)}`;
