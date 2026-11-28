/**
 * The Champion's rank: display only (the score and the map never read it).
 * By the wallet's $WERGILD balance, in whole tokens; the King is the largest holder of each Banner.
 */
export type RankId = "serf" | "levy" | "man-at-arms" | "knight" | "lord" | "king";

export interface Rank {
  id: RankId;
  name: string;
  /** whole tokens needed (the King has no threshold: he holds the most of his Banner) */
  min: number;
}

/** By balance, lowest first. Under 1,000 tokens: no rank yet. */
export const RANKS: Rank[] = [
  { id: "serf", name: "Serf", min: 1_000 },
  { id: "levy", name: "Levy", min: 10_000 },
  { id: "man-at-arms", name: "Man-at-arms", min: 100_000 },
  { id: "knight", name: "Knight", min: 1_000_000 },
  { id: "lord", name: "Lord", min: 10_000_000 },
];
export const KING: Rank = { id: "king", name: "King", min: Infinity };

/** Order of all ranks, the King last (for "did the player go up?"). */
export const RANK_ORDER: RankId[] = [...RANKS.map((r) => r.id), "king"];

export interface Standing {
  /** null under 1,000 tokens */
  rank: Rank | null;
  /** the next rank by balance and the tokens still missing; null for a Lord or the King */
  next: { rank: Rank; missing: number } | null;
}

export function standingOf(tokens: number, king: boolean): Standing {
  if (king) return { rank: KING, next: null };
  let rank: Rank | null = null;
  for (const r of RANKS) if (tokens >= r.min) rank = r;
  const nextRank = RANKS.find((r) => tokens < r.min) ?? null;
  return { rank, next: nextRank ? { rank: nextRank, missing: Math.ceil(nextRank.min - tokens) } : null };
}
