/**
 * The Tithe: every donation to the World Monuments Fund (via Donate.gg), filled by hand.
 * One entry per donation, oldest first. Each lights one candle on /tithe.
 * Never add an entry without its real on-chain transaction.
 *
 * Example: { date: "2026-12-06", amountSol: 1.25, txSignature: "5h…" }
 */
export type Tithe = {
  /** ISO date of the donation, e.g. "2026-12-06" */
  date: string;
  /** SOL given */
  amountSol: number;
  /** Solana transaction signature (opened on Solscan) */
  txSignature: string;
};

export const TITHES: Tithe[] = [];
