/**
 * The two public wallets that receive the creator fees, shown on /tithe.
 * Leave a field empty until launch: the page then says "Address revealed at launch".
 */
export type Chapel = {
  /** receives 10% of creator fees, donated every Sunday to the World Monuments Fund */
  titheWallet: string;
  /** receives 90% of creator fees, buys back and burns $WERGILD every Sunday */
  fireWallet: string;
};

export const CHAPEL: Chapel = { titheWallet: "", fireWallet: "" };
