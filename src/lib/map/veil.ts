import type { FactionId } from "@/lib/factions";

/**
 * Rule 12 — the Changelings' Veil, on screen: the Banners whose numbers the server sends rounded
 * (MapPayload.veiled). Their figures are shown with "≈" (display only; set by the map page).
 */
let veiled = new Set<FactionId>();
export const setVeiled = (list: FactionId[]) => {
  veiled = new Set(list);
};
export const isVeiled = (f: FactionId) => veiled.has(f);
/** "623", or "≈600" for a veiled Banner */
export const shownForce = (f: FactionId, n: number) => `${veiled.has(f) ? "≈" : ""}${Math.round(n).toLocaleString("en-US")}`;
