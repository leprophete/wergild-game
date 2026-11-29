import { DIMINISHING_THRESHOLD, SERF_MAX_SOLDIERS, TOKENS_PER_SOLDIER, TOKEN_DECIMALS, VETERAN_MAX_DAYS } from "@config/game";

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
