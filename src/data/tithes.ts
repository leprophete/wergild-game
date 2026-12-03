/**
 * The Tithe: every handover to the town hall of Saint-Martin-de-Queyrières for the chapel of Sachas, filled by hand.
 * One entry per handover, oldest first. Each lights one candle on /tithe.
 * Never add an entry without its real on-chain transaction (the one that leaves the Tithe wallet).
 *
 * Example: { date: "2026-12-06", amountSol: 1.25, txSignature: "5h…" }
 */
export type Tithe = {
  /** ISO date of the handover, e.g. "2026-12-06" */
  date: string;
  /** SOL handed over */
  amountSol: number;
  /** Solana transaction signature (opened on Solscan) */
  txSignature: string;
};

export const TITHES: Tithe[] = [];
