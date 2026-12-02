import {
  BANNER_UNLOCKS,
  DIMINISHING_THRESHOLD,
  FORTRESS_DEFENSE,
  GOBLIN_MINE_MULTIPLIER,
  HORN_RALLY_MIN,
  HORN_RALLY_PCT,
  LAUNCH_BANNERS,
  MINE_MULTIPLIER,
  RUINS_TOWER_MULTIPLIER,
  SERF_MAX_SOLDIERS,
  TOKENS_PER_SOLDIER,
  TOKEN_DECIMALS,
  UNBURIED_DILUTION,
  UPRISING_MULTIPLIER,
  VETERAN_MAX_DAYS,
} from "@config/game";
import { FACTION_IDS, type FactionId } from "@/lib/factions";
import type { TerrainKind } from "@/lib/map/mask";

/** Rule 1 — one soldier per TOKENS_PER_SOLDIER whole tokens. `rawBalance` is in base units. */
export function soldiersFromBalance(rawBalance: bigint | string | number): number {
  const raw = BigInt(typeof rawBalance === "number" ? Math.floor(rawBalance) : rawBalance);
  const unit = BigInt(10) ** BigInt(TOKEN_DECIMALS) * BigInt(TOKENS_PER_SOLDIER);
  return Number(raw / unit);
}

/** Rule 2 — seniority keeps growing from the last balance change. */
export function currentAgeDays(ageDays: number, ageUpdatedAt: number, now = Date.now()) {
  return Math.max(0, ageDays + (now - ageUpdatedAt) / 86_400_000);
}

export const veteranMultiplier = (ageDays: number) => 1 + Math.min(ageDays, VETERAN_MAX_DAYS) / VETERAN_MAX_DAYS;

/** Rule 2 — a player's force: floor(soldiers × veteran multiplier). Linear: reserve, deployment, the per-cell cap, the Banner cap. */
export const rawForceOf = (soldiers: number, ageDays: number) => Math.floor(soldiers * veteranMultiplier(ageDays));

/**
 * Rule 2 — diminishing force, applied to a BANNER's total force on one cell (cell_strength in
 * Postgres): F up to the threshold, then 2 × √(threshold × F) − threshold, floored. Continuous at
 * the threshold and never above F. Mirrors public.effective_force() operation for operation (float8
 * multiply, sqrt, multiply, subtract, floor) so both give the same integer. 100 000 → 53 245.
 */
export function effectiveForce(raw: number, threshold = DIMINISHING_THRESHOLD): number {
  const f = Math.floor(raw);
  if (f <= threshold) return Math.max(0, f);
  return Math.floor(2 * Math.sqrt(threshold * f) - threshold);
}

/** A player's force (linear since rules v2: splitting tokens over wallets changes nothing). */
export const forceOf = rawForceOf;

/** A Banner's strength on a cell: the diminishing rule on the sum of its members' force there. */
export const bannerStrength = (totalForce: number) => effectiveForce(totalForce);

/** Rule 4 (Forage): a Serf holds 1 to SERF_MAX_SOLDIERS soldiers; a Serf who takes an empty cell earns Renown for it. */
export const isSerf = (soldiers: number) => soldiers >= 1 && soldiers <= SERF_MAX_SOLDIERS;

// ---------------------------------------------------------------------------
// Rule 12 — terrain and Banner powers (each switched on per season)
// ---------------------------------------------------------------------------
export interface SeasonRules {
  /** seasons.terrain: mines, fortresses, marshes and ruins have their effect */
  terrain: boolean;
  /** seasons.powers: each Banner's power */
  powers: boolean;
  /** seasons.open_factions: the Banners that play (null or absent: all five) */
  open?: FactionId[] | null;
}
export const PLAIN_RULES: SeasonRules = { terrain: false, powers: false };

/**
 * The season's leader: the one Banner with the most points so far (none while two share the top
 * or nobody scored). Mirrors public.season_leader().
 */
export function seasonLeader(points: Partial<Record<FactionId, number>>): FactionId | null {
  const top = Math.max(...FACTION_IDS.map((f) => points[f] ?? 0));
  if (top <= 0) return null;
  const at = FACTION_IDS.filter((f) => (points[f] ?? 0) === top);
  return at.length === 1 ? at[0] : null;
}

/**
 * A Banner's strength on a cell (mirrors public.banner_strength()): the diminishing rule on its
 * total, then ×FORTRESS_DEFENSE for the holder of a fortress (terrain), then ×UPRISING_MULTIPLIER
 * for the Wretches where the season's leader (not themselves) holds the cell or has soldiers on
 * it (powers). Each step floored.
 */
export function cellStrength(
  total: number,
  o: { faction: FactionId; owner: FactionId | null; terrain: TerrainKind | null; leader: FactionId | null; leaderHere: boolean; rules: SeasonRules },
  threshold = DIMINISHING_THRESHOLD,
): number {
  let e = effectiveForce(total, threshold);
  if (o.rules.terrain && o.terrain === "fortress" && o.faction === o.owner) e = Math.floor(e * FORTRESS_DEFENSE);
  if (o.rules.powers && o.faction === "wretches" && o.leader && o.leader !== "wretches" && o.leaderHere) e = Math.floor(e * UPRISING_MULTIPLIER);
  return e;
}

/**
 * What a cell's points are worth to the Banner holding it (mirrors public.cell_points_for()):
 * a mine ×MINE_MULTIPLIER (×GOBLIN_MINE_MULTIPLIER for the Goblins with powers); a watchtower
 * ×RUINS_TOWER_MULTIPLIER for the Banner that holds every ruin.
 */
export function cellPointsFor(
  points: number,
  o: { faction: FactionId; terrain: TerrainKind | null; watchtower: boolean; ruinsHolder: FactionId | null; rules: SeasonRules },
): number {
  let p = points;
  if (o.rules.terrain && o.terrain === "mine") p *= o.rules.powers && o.faction === "goblins" ? GOBLIN_MINE_MULTIPLIER : MINE_MULTIPLIER;
  if (o.rules.terrain && o.watchtower && o.ruinsHolder === o.faction) p *= RUINS_TOWER_MULTIPLIER;
  return p;
}

/**
 * Rule 2 + 12 — seniority after a balance change (mirrors public.apply_balance()): fresh tokens
 * dilute it (age × old / new); for the Unburied with powers, only half as much.
 */
export function ageAfterBalance(age: number, oldBalance: number, newBalance: number, unburiedPower = false): number {
  if (newBalance <= oldBalance || newBalance <= 0) return age;
  if (unburiedPower) return (age * (oldBalance + (newBalance - oldBalance) * (1 - UNBURIED_DILUTION))) / newBalance;
  return (age * oldBalance) / newBalance;
}

/** Banners opened for a season planned now, given the sworn players (rule 12). */
/** War horn: how many members must answer — HORN_RALLY_MIN, or HORN_RALLY_PCT of the active ones if fewer, at least 2. */
export const hornNeeded = (active: number) => Math.max(2, Math.min(HORN_RALLY_MIN, Math.ceil(HORN_RALLY_PCT * Math.max(active, 0))));

export function openBanners(sworn: number): FactionId[] {
  const open = new Set<FactionId>(LAUNCH_BANNERS);
  for (const u of BANNER_UNLOCKS) if (sworn >= u.sworn) open.add(u.faction);
  return FACTION_IDS.filter((f) => open.has(f));
}
