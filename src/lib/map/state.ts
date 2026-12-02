import { CONTESTED_GAP_PCT } from "@config/game";
import { bannerStrength, forceOf, rawForceOf, veteranMultiplier } from "@/lib/game/rules";
import { FACTION_IDS, type FactionId } from "@/lib/factions";

/** Dynamic, per-season state of a cell (what the server will send in step 2). */
export interface CellState {
  id: number;
  owner: FactionId | null;
  /** Total force per Banner present on the cell. */
  forces: Partial<Record<FactionId, number>>;
  /** Force deployed by the current player on this cell. */
  mine: number;
  /** "Wet ink": epoch ms until which my soldiers are locked here. */
  wetUntil: number | null;
  /** Server-computed flag (live data). When absent, it is derived from the forces. */
  contested?: boolean;
}

export interface PlayerState {
  wallet: string;
  faction: FactionId;
  soldiers: number;
  ageDays: number;
  /** whole $WERGILD tokens held (the Champion's rank); defaults to soldiers × TOKENS_PER_SOLDIER */
  tokens?: number;
  /** the largest holder of the Banner */
  king?: boolean;
  /** rule 10: an excluded wallet has no Champion */
  excluded?: boolean;
  /** this season's Renown, and the part of it won by Forage (shown under the Champion) */
  renown?: number;
  forageRenown?: number;
  /** the War Report's finest prize of the week (see MeResponse.bestTake) */
  bestTake?: { cell: number; from: FactionId; at: number } | null;
}

export type EventType = "tithe" | "plague" | "rush" | "blitz";
export interface GameEvent {
  id: string;
  type: EventType;
  zone: { x: number; y: number; w: number; h: number } | null;
  announcedAt: number;
  startsAt: number;
  endsAt: number;
}

export interface FeedEntry {
  id: string;
  at: number;
  text: string;
}

/** A player's force (rule 2, linear): reserve, deployment, the per-cell cap. */
export const playerForce = (p: Pick<PlayerState, "soldiers" | "ageDays">) => forceOf(p.soldiers, p.ageDays);
/** Same as playerForce since rules v2 (the diminishing rule is on each Banner's total per cell). */
export const playerRawForce = (p: Pick<PlayerState, "soldiers" | "ageDays">) => rawForceOf(p.soldiers, p.ageDays);

export { veteranMultiplier };

export const totalForce = (c: CellState) => FACTION_IDS.reduce((s, f) => s + (c.forces[f] ?? 0), 0);

/** Banners present on a cell, strongest first. */
export function rankedForces(c: CellState): { faction: FactionId; force: number }[] {
  return FACTION_IDS.map((f) => ({ faction: f, force: c.forces[f] ?? 0 }))
    .filter((e) => e.force > 0)
    .sort((a, b) => b.force - a.force);
}

/**
 * Rule 5: strongest Banner owns the cell; on a tie, the previous owner keeps it. `forces` are each
 * Banner's summed force; rule 2's diminishing applies to each total (bannerStrength) before comparing.
 */
export function resolveOwner(prev: FactionId | null, forces: Partial<Record<FactionId, number>>): FactionId | null {
  let best = 0;
  let leaders: FactionId[] = [];
  for (const f of FACTION_IDS) {
    const v = bannerStrength(forces[f] ?? 0);
    if (v <= 0) continue;
    if (v > best) {
      best = v;
      leaders = [f];
    } else if (v === best) leaders.push(f);
  }
  if (leaders.length === 0) return null;
  if (leaders.length === 1) return leaders[0];
  // a tie among challengers that excludes the holder leaves the cell without a lord
  return prev && leaders.includes(prev) ? prev : null;
}

/** Contested: the top two Banners are within CONTESTED_GAP_PCT of each other. */
export function isContested(c: CellState): boolean {
  if (c.contested !== undefined) return c.contested;
  const r = rankedForces(c);
  if (r.length < 2) return false;
  return (r[0].force - r[1].force) / r[0].force < CONTESTED_GAP_PCT / 100;
}

export const inZone = (x: number, y: number, z: GameEvent["zone"]) =>
  !!z && x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h;

/** Rule 12 (powers) — a war horn sounded by a King over a cell (GET /api/map). */
export interface WarHorn {
  cell: number;
  faction: FactionId;
  /** members who must answer, and how many have */
  needed: number;
  rallied: number;
  blownAt: number;
  /** answered: the scored hours it doubles, [from, until) — null while it calls */
  from: number | null;
  until: number | null;
}

/** calling (waiting for its members), answered (doubling, or about to), or spent */
export function hornState(h: WarHorn, now: number, rallyMinutes: number): "calling" | "answered" | "spent" {
  if (h.until !== null) return h.until > now ? "answered" : "spent";
  return h.blownAt + rallyMinutes * 60_000 > now ? "calling" : "spent";
}

/** When a Banner's King may sound the horn again (null: now). */
export function hornReadyAt(horns: WarHorn[], faction: FactionId, cooldownHours: number, now: number): number | null {
  const last = Math.max(0, ...horns.filter((h) => h.faction === faction).map((h) => h.blownAt));
  const at = last + cooldownHours * 3_600_000;
  return last && at > now ? at : null;
}
