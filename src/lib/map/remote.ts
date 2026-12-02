import type { SupabaseClient } from "@supabase/supabase-js";
import { GRID_W, HORN_COOLDOWN_HOURS } from "@config/game";
import { FACTION_IDS, type FactionId } from "@/lib/factions";
import type { CellState, GameEvent, WarHorn } from "./state";

/** Wire format of GET /api/map — compact, one entry per cell in local id order (y * 48 + x). */
export interface MapPayload {
  season: { id: number; number: number; name: string; startsAt: number; endsAt: number; powers?: boolean; terrain?: boolean; open?: FactionId[] | null };
  /** rule 12 (powers): Banner indexes whose numbers are veiled (rounded) — the Changelings */
  veiled?: number[];
  /** [ownerIndex | -1, contested 0/1] per cell */
  cells: [number, 0 | 1][];
  /** [localCellId, factionIndex, force] */
  strengths: [number, number, number][];
  events: GameEvent[];
  scores: Record<FactionId, number>;
  /** points of the last scored hour, per Banner */
  lastHour: Record<FactionId, number>;
  /** the last scored hours (newest first, 8 at most): [hour (ms), points per Banner index] — the Chronicle */
  hours?: [number, number[]][];
  /** latest cells.captured_at of the season (ms): the war strip's "last battle"; null if none yet */
  lastBattleAt?: number | null;
  /** cells taken in the last hour, oldest first: [localCellId, new owner index, captured_at (ms)] (war mode: arrows, replay) */
  recent?: [number, number, number][];
  /** rule 12 (powers): the Kings' bounties of this hour — [localCellId, King's Banner index] */
  bounties?: [number, number][];
  /** rule 12 (powers): war horns sounded in the last HORN_COOLDOWN_HOURS, or still doubling */
  horns?: WarHorn[];
  /** rule 12: the names fortresses bear, carved by their namers in earlier seasons — [localCellId, name] */
  fortressNames?: [number, string][];
  generatedAt: number;
  /** no season is running: this is the demo season's final map (Season 0), read only */
  frozen?: boolean;
}

const PAGE = 1000; // PostgREST max rows per request

export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

const fIndex = (f: string | null) => (f ? FACTION_IDS.indexOf(f as FactionId) : -1);

/**
 * Reads the active season's public map. Works with the publishable key (RLS: public read).
 * With no season running, the demo season's final map (Season 0, as the knell left it), marked
 * frozen: the map is never empty. Null only if there is neither.
 */
export async function loadMapPayload(sb: SupabaseClient): Promise<MapPayload | null> {
  const { data: active, error: sErr } = await sb
    .from("seasons")
    .select("id, number, name, starts_at, ends_at, powers, terrain, open_factions")
    .eq("status", "active")
    .maybeSingle();
  if (sErr) throw sErr;
  let season = active;
  if (!season) {
    const { data: demo, error: dErr } = await sb
      .from("seasons")
      .select("id, number, name, starts_at, ends_at, powers, terrain, open_factions")
      .eq("number", 0)
      .eq("status", "ended")
      .maybeSingle();
    if (dErr) throw dErr;
    season = demo;
  }
  if (!season) return null;
  const frozen = !active;

  const [cells, strengths, events, ticks, battle, chronicle, hornRows, named] = await Promise.all([
    fetchAll<{ id: number; x: number; y: number; owner_faction_id: string | null; contested: boolean; captured_at: string | null }>((a, b) =>
      sb.from("cells").select("id, x, y, owner_faction_id, contested, captured_at").eq("season_id", season.id).order("id").range(a, b),
    ),
    fetchAll<{ cell_id: number; faction_id: string; force: number }>((a, b) =>
      sb.rpc("map_strengths", { p_season_id: season.id }).order("cell_id").range(a, b),
    ),
    sb
      .from("events")
      .select("id, type, zone_x, zone_y, zone_w, zone_h, announced_at, starts_at, ends_at")
      .eq("season_id", season.id)
      .gt("ends_at", new Date().toISOString())
      .lte("announced_at", new Date().toISOString())
      .order("starts_at"),
    fetchAll<{ faction_id: string; points: number; hour: string }>((a, b) =>
      sb.from("score_ticks").select("faction_id, points, hour").eq("season_id", season.id).order("hour").range(a, b),
    ),
    sb
      .from("cells")
      .select("captured_at")
      .eq("season_id", season.id)
      .not("captured_at", "is", null)
      .order("captured_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    // the Kings' bounties: posted by the last tick, good until the next one
    season.powers && active
      ? sb.from("monk_chronicle").select("hour, facts").eq("season_id", season.id).order("hour", { ascending: false }).limit(1).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    season.powers && active
      ? sb
          .from("war_horns")
          .select("cell_id, faction_id, needed, rallied, blown_at, doubles_from, doubles_until")
          .eq("season_id", season.id)
          .or(`blown_at.gt.${new Date(Date.now() - HORN_COOLDOWN_HOURS * 3_600_000).toISOString()},doubles_until.gt.${new Date().toISOString()}`)
          .order("blown_at")
      : Promise.resolve({ data: null, error: null }),
    // approved names only (RLS); the latest wins
    sb.from("fortress_names").select("x, y, name, seasons!inner(number)").eq("status", "approved").lt("seasons.number", season.number),
  ]);
  if (events.error) throw events.error;
  // the last battle is extra: if it cannot be read, the strip simply leaves it out
  const lastBattle = battle.error ? null : (battle.data as { captured_at: string } | null)?.captured_at;

  const localOf = new Map<number, number>();
  const outCells: [number, 0 | 1][] = [];
  const recent: [number, number, number][] = [];
  const hourAgo = Date.now() - 3_600_000;
  for (const c of cells) {
    const local = c.y * GRID_W + c.x;
    localOf.set(c.id, local);
    outCells[local] = [fIndex(c.owner_faction_id), c.contested ? 1 : 0];
    const at = c.captured_at ? Date.parse(c.captured_at) : 0;
    if (at > hourAgo && c.owner_faction_id) recent.push([local, fIndex(c.owner_faction_id), at]);
  }
  recent.sort((a, b) => a[2] - b[2]);
  const scores = Object.fromEntries(FACTION_IDS.map((f) => [f, 0])) as Record<FactionId, number>;
  const lastHour = Object.fromEntries(FACTION_IDS.map((f) => [f, 0])) as Record<FactionId, number>;
  const latest = ticks.reduce((m, t) => (t.hour > m ? t.hour : m), "");
  for (const t of ticks) {
    scores[t.faction_id as FactionId] += Number(t.points);
    if (t.hour === latest) lastHour[t.faction_id as FactionId] = Number(t.points);
  }
  // points are time-weighted (2 decimals): the season total shown whole, the last hour to a tenth
  for (const f of FACTION_IDS) {
    scores[f] = Math.round(scores[f]);
    lastHour[f] = Math.round(lastHour[f] * 10) / 10;
  }

  // the Chronicle: the last 8 scored hours
  const byHour = new Map<string, number[]>();
  for (const t of ticks) {
    const row = byHour.get(t.hour) ?? FACTION_IDS.map(() => 0);
    row[fIndex(t.faction_id)] += Number(t.points);
    byHour.set(t.hour, row);
  }
  const hours = [...byHour.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .slice(0, 8)
    .map(([h, pts]) => [Date.parse(h), pts.map((v) => Math.round(v * 10) / 10)] as [number, number[]]);

  // a bounty is good for the hour after the tick that posted it (the facts' hour + 2 h)
  const facts = (chronicle.data as { hour: string; facts: { bounties?: { faction: string; x: number; y: number }[] } } | null) ?? null;
  const bounties: [number, number][] =
    !chronicle.error && facts && Date.parse(facts.hour) + 2 * 3_600_000 > Date.now()
      ? (facts.facts.bounties ?? []).filter((b) => fIndex(b.faction) >= 0).map((b) => [b.y * GRID_W + b.x, fIndex(b.faction)])
      : [];

  type HornRow = { cell_id: number; faction_id: string; needed: number; rallied: number; blown_at: string; doubles_from: string | null; doubles_until: string | null };
  const horns: WarHorn[] = hornRows.error
    ? []
    : ((hornRows.data ?? []) as HornRow[])
        .filter((h) => localOf.has(h.cell_id) && fIndex(h.faction_id) >= 0)
        .map((h) => ({
          cell: localOf.get(h.cell_id)!,
          faction: h.faction_id as FactionId,
          needed: h.needed,
          rallied: h.rallied,
          blownAt: Date.parse(h.blown_at),
          from: h.doubles_from ? Date.parse(h.doubles_from) : null,
          until: h.doubles_until ? Date.parse(h.doubles_until) : null,
        }));

  const fortressNames: [number, string][] = [];
  if (!named.error) {
    const latest = new Map<number, { n: number; name: string }>();
    for (const r of (named.data ?? []) as unknown as { x: number; y: number; name: string; seasons: { number: number } }[]) {
      const id = r.y * GRID_W + r.x;
      if ((latest.get(id)?.n ?? -1) < r.seasons.number) latest.set(id, { n: r.seasons.number, name: r.name });
    }
    for (const [id, v] of latest) fortressNames.push([id, v.name]);
  }

  return {
    hours,
    ...(bounties.length ? { bounties } : {}),
    ...(fortressNames.length ? { fortressNames } : {}),
    ...(horns.length ? { horns } : {}),
    season: {
      id: season.id,
      number: season.number,
      name: season.name,
      startsAt: Date.parse(season.starts_at),
      endsAt: Date.parse(season.ends_at),
      powers: !!season.powers,
      terrain: !!season.terrain,
      open: (season.open_factions as FactionId[] | null) ?? null,
    },
    cells: outCells,
    strengths: strengths
      .filter((s) => localOf.has(s.cell_id))
      .map((s) => [localOf.get(s.cell_id)!, fIndex(s.faction_id), veil(Number(s.force), !!season.powers && s.faction_id === "changelings")]),
    ...(season.powers ? { veiled: [fIndex("changelings")] } : {}),
    events: (events.data ?? []).map((e) => ({
      id: String(e.id),
      type: e.type,
      zone: e.zone_x === null ? null : { x: e.zone_x, y: e.zone_y, w: e.zone_w, h: e.zone_h },
      announcedAt: Date.parse(e.announced_at),
      startsAt: Date.parse(e.starts_at),
      endsAt: Date.parse(e.ends_at),
    })),
    scores,
    lastHour,
    lastBattleAt: lastBattle ? Date.parse(lastBattle) : null,
    recent,
    generatedAt: Date.now(),
    ...(frozen ? { frozen: true } : {}),
  };
}

/**
 * Rule 12 — the Changelings' Veil: their numbers leave the server rounded to one significant
 * figure (623 → 600, 1 480 → 1 000, 18 400 → 20 000); the pawns still show their strength.
 */
export function veil(force: number, veiled: boolean): number {
  if (!veiled || force < 10) return force;
  const p = 10 ** Math.floor(Math.log10(force));
  return Math.round(force / p) * p;
}

/** Rebuilds the renderer's CellState[] from the wire payload. */
export function payloadToCells(p: MapPayload): CellState[] {
  const cells: CellState[] = p.cells.map(([o, contested], id) => ({
    id,
    owner: o >= 0 ? FACTION_IDS[o] : null,
    forces: {},
    mine: 0,
    wetUntil: null,
    contested: contested === 1,
  }));
  for (const [id, f, force] of p.strengths) cells[id].forces[FACTION_IDS[f]] = force;
  return cells;
}
