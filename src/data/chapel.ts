/**
 * The two public wallets that receive the creator fees, shown on /tithe.
 * Leave a field empty until launch: the page then says "Address revealed at launch".
 */
export type Chapel = {
  /** receives 10% of creator fees, a wallet of its own: kept for the chapel of Sachas until handed to the town hall of Saint-Martin-de-Queyrières */
  titheWallet: string;
  /** receives 90% of creator fees, buys back and burns $WERGILD every Sunday */
  fireWallet: string;
};

export const CHAPEL: Chapel = { titheWallet: "", fireWallet: "" };
