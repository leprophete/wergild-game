/** Formatting shared by the Chapel's altars (/tithe). */

export const solscanTx = (sig: string) => `https://solscan.io/tx/${encodeURIComponent(sig)}`;
export const solscanAccount = (addr: string) => `https://solscan.io/account/${encodeURIComponent(addr)}`;

/** "2026-12-06" → "6 Dec 2026" (read as a calendar day, never shifted by the visitor's time zone) */
export function fmtDate(iso: string): string {
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export const fmtSol = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 3 });
export const fmtTokens = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 0 });
