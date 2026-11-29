import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MONK_X_ENABLED } from "@config/game";
import { monkLine, postMonkLine, type MonkEntry, type MonkFacts } from "./monk";

/** The latest chronicled hours of all seasons, newest first (public read). */
export async function loadMonkEntries(sb: SupabaseClient, limit: number): Promise<MonkEntry[]> {
  const { data, error } = await sb
    .from("monk_chronicle")
    .select("hour, facts")
    .order("hour", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((r) => ({ hour: Date.parse(r.hour), facts: r.facts as MonkFacts }));
}

/**
 * Posts the Monk's newest unposted line on X (one per run, called by the 10-minute job).
 * Does nothing while MONK_X_ENABLED is false. Lines older than 2 hours are never posted late.
 */
export async function postPendingMonkLine(sb: SupabaseClient): Promise<boolean> {
  if (!MONK_X_ENABLED) return false;
  const { data, error } = await sb
    .from("monk_chronicle")
    .select("id, facts")
    .is("posted_at", null)
    .gt("hour", new Date(Date.now() - 3 * 3_600_000).toISOString())
    .order("hour", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) return false;
  const ok = await postMonkLine(monkLine(data.facts as MonkFacts), { enabled: MONK_X_ENABLED, token: process.env.MONK_X_BEARER_TOKEN });
  if (ok) await sb.from("monk_chronicle").update({ posted_at: new Date().toISOString() }).eq("id", data.id);
  return ok;
}
