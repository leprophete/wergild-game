import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BANNER_UNLOCKS } from "@config/game";
import type { FactionId } from "@/lib/factions";
import type { SeasonRules } from "./rules";

export interface SeasonSetup extends SeasonRules {
  /** the Banners that play (null: all five) */
  open: FactionId[] | null;
}
const NONE: SeasonSetup = { terrain: false, powers: false, open: null };

/**
 * Rule 12 — the rules of the running season, or of the next one planned when none runs (what
 * /join offers). Plain rules when there is neither.
 */
export async function loadSeasonSetup(sb: SupabaseClient, which: "active" | "active-or-next" = "active-or-next"): Promise<SeasonSetup> {
  const { data, error } = await sb
    .from("seasons")
    .select("status, starts_at, powers, terrain, open_factions")
    .in("status", which === "active" ? ["active"] : ["active", "scheduled"])
    .order("starts_at");
  if (error) throw error;
  const s = (data ?? []).find((r) => r.status === "active") ?? (data ?? [])[0];
  if (!s) return NONE;
  return { terrain: !!s.terrain, powers: !!s.powers, open: (s.open_factions as FactionId[] | null) ?? null };
}

/** How many sworn players open a sealed Banner (null if it never opens by itself). */
export const opensAt = (f: FactionId) => BANNER_UNLOCKS.find((u) => u.faction === f)?.sworn ?? null;
