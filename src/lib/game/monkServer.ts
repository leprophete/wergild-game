import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MONK_X_ENABLED } from "@config/game";
import { FACTION_IDS, type FactionId } from "@/lib/factions";
import { monkLine, postMonkLine, type MonkEntry, type MonkFacts } from "./monk";

/** The latest chronicled hours, newest first (public read): of one season, or of all seasons. */
export async function loadMonkEntries(sb: SupabaseClient, limit: number, seasonId?: number): Promise<MonkEntry[]> {
  let q = sb.from("monk_chronicle").select("hour, facts").order("hour", { ascending: false }).limit(limit);
  if (seasonId !== undefined) q = q.eq("season_id", seasonId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map((r) => ({ hour: Date.parse(r.hour), facts: r.facts as MonkFacts }));
}

/**
 * The demo season's last hours (Season 0), shown before launch. Season 0 predates the Chronicle:
 * only its points per hour were recorded, so these facts hold the hour's points and the leader at
 * that knell, nothing else (no capture, no player). Newest first; null if Season 0 is gone.
 */
export async function loadDemoEntries(sb: SupabaseClient, count: number): Promise<{ seasonStart: number; entries: MonkEntry[] } | null> {
  const { data: s, error: sErr } = await sb.from("seasons").select("id, starts_at").eq("number", 0).eq("status", "ended").maybeSingle();
  if (sErr) throw sErr;
  if (!s) return null;
  const [{ data: last, error: tErr }, { data: arch, error: aErr }] = await Promise.all([
    sb.from("score_ticks").select("hour, faction_id, points").eq("season_id", s.id).order("hour", { ascending: false }).limit(count * FACTION_IDS.length),
    sb.from("season_archives").select("scores").eq("season_id", s.id).maybeSingle(),
  ]);
  if (tErr) throw tErr;
  if (aErr) throw aErr;
  const byHour = new Map<string, Partial<Record<FactionId, number>>>();
  for (const t of last ?? []) {
    const h = byHour.get(t.hour) ?? {};
    h[t.faction_id as FactionId] = Number(t.points);
    byHour.set(t.hour, h);
  }
  // the season's final totals, walked back hour by hour: the totals at each knell
  const totals = Object.fromEntries(FACTION_IDS.map((f) => [f, Number((arch?.scores as Record<string, number> | null)?.[f] ?? 0)])) as Record<FactionId, number>;
  const entries: MonkEntry[] = [];
  for (const [hour, points] of [...byHour.entries()].sort((a, b) => Date.parse(b[0]) - Date.parse(a[0])).slice(0, count)) {
    const lead = FACTION_IDS.map((f) => [f, totals[f]] as const).sort((a, b) => b[1] - a[1] || FACTION_IDS.indexOf(a[0]) - FACTION_IDS.indexOf(b[0]))[0];
    entries.push({
      hour: Date.parse(hour),
      facts: { hour: new Date(hour).toISOString(), points, leader: lead && lead[1] > 0 ? { faction: lead[0], points: Math.round(lead[1] * 100) / 100 } : null },
    });
    for (const f of FACTION_IDS) totals[f] -= points[f] ?? 0;
  }
  return { seasonStart: Date.parse(s.starts_at), entries };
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
