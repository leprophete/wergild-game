/**
 * The Fire: every Sunday buy-back and burn of $WERGILD, filled by hand.
 * One entry per burn, oldest first. The brazier on /tithe grows with their number.
 * Never add an entry without its real on-chain transaction.
 *
 * Example: { date: "2026-12-06", tokensBurned: 1250000, solUsed: 11.2, txSignature: "3k…" }
 */
export type Burn = {
  /** ISO date of the burn, e.g. "2026-12-06" */
  date: string;
  /** $WERGILD burned */
  tokensBurned: number;
  /** SOL spent buying it back */
  solUsed: number;
  /** Solana transaction signature of the burn (opened on Solscan) */
  txSignature: string;
};

export const BURNS: Burn[] = [];
