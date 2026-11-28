import { DIMINISHING_COEF, DIMINISHING_THRESHOLD, TOKENS_PER_SOLDIER, TOKEN_DECIMALS, VETERAN_MAX_DAYS } from "@config/game";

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

/** Rule 2 — raw force F = floor(soldiers × veteran multiplier), before the diminishing rule. */
export const rawForceOf = (soldiers: number, ageDays: number) => Math.floor(soldiers * veteranMultiplier(ageDays));

/**
 * Rule 2 — diminishing force: F up to the threshold, then threshold + coef × √(F − threshold),
 * floored. Mirrors public.effective_force() in Postgres operation for operation (float8 sqrt,
 * multiply, add, floor) so both give the same integer. 100 000 → 40 000.
 */
export function effectiveForce(raw: number, threshold = DIMINISHING_THRESHOLD, coef = DIMINISHING_COEF): number {
  const f = Math.floor(raw);
  if (f <= threshold) return Math.max(0, f);
  return Math.floor(threshold + coef * Math.sqrt(f - threshold));
}

/** The force that counts everywhere: reserve, deployment, caps, score. */
export const forceOf = (soldiers: number, ageDays: number) => effectiveForce(rawForceOf(soldiers, ageDays));
