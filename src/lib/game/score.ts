/**
 * Rule 7 — one hour of score, in TypeScript. Mirrors public.score_tick() (Postgres, rules v2) step
 * for step, so the rules can be tested without a database (tests/season.test.ts). The server
 * never calls this: the real tick runs in Postgres every full hour.
 *
 *  1. each player's force for the hour is their LOWEST force during it (minForce, linear);
 *  2. a deployment is worth force × min(1, minForce / deployed);
 *  3. each Banner's strength on a cell = the diminishing rule on its members' total there
 *     (bannerStrength); the strongest owns the cell at the full hour, the holder keeps a tie;
 *     a Capital always belongs to its Banner and scores nothing;
 *  4. the hour is cut at every change of owner (live map): each earlier stretch scores for the
 *     Banner that held the cell, in proportion to its minutes; the last stretch goes to the owner
 *     of step 3;
 *  5. the Banner(s) last in the season's points so far score ×OUTSIDER_MULTIPLIER (not when all are level);
 *  6. Renown: a cell's time-weighted points shared among its holder's members on it, by force;
 *  7. Forage: a forager still on its cell, held by its Banner at the full hour, earns FORAGE_RENOWN.
 */
import { DIMINISHING_THRESHOLD, FORAGE_RENOWN, OUTSIDER_MULTIPLIER } from "@config/game";
import { FACTION_IDS, type FactionId } from "@/lib/factions";
import { effectiveForce } from "./rules";

export interface HourCell {
  id: number;
  /** points of the cell for this hour (1, 3 for a watchtower, × the Tithe); a Capital scores 0 */
  points: number;
  /** the Banner whose Capital this is, if any */
  capitalOf?: FactionId | null;
  /** owner at the start of the hour (live map) */
  ownerAtStart: FactionId | null;
  /** changes of owner during the hour (live map): minute 0–60, new owner */
  changes?: { minute: number; owner: FactionId | null }[];
  /** the cell's owner on the live map at the full hour (only used to break a tie) */
  ownerNow?: FactionId | null;
  /** the Serf who foraged it, if it still remembers one */
  forager?: string | null;
}

export interface HourPlayer {
  wallet: string;
  faction: FactionId;
  /** lowest force during the hour (linear: floor(soldiers × veteran multiplier)) */
  minForce: number;
  /** force deployed per cell id at the full hour */
  deployed: Record<number, number>;
}

export interface HourResult {
  /** Banner points for the hour (2 decimals, outsider bonus included) */
  points: Record<FactionId, number>;
  /** owner of each cell at the full hour, from the lowest forces */
  owners: Record<number, FactionId | null>;
  /** Renown gained per wallet (2 decimals, Forage included) */
  renown: Record<string, number>;
  /** the Forage part of it */
  forage: Record<string, number>;
  /** Banners that got the outsider bonus */
  outsider: FactionId[];
}

const r2 = (v: number) => Math.round(v * 100) / 100;

export function scoreHour(cells: HourCell[], players: HourPlayer[], seasonSoFar: Partial<Record<FactionId, number>> = {}): HourResult {
  // 1–2. what each deployment is worth this hour
  const eff: { cell: number; wallet: string; faction: FactionId; force: number }[] = [];
  for (const p of players) {
    const deployed = Object.values(p.deployed).reduce((s, v) => s + v, 0);
    if (deployed <= 0) continue;
    const k = Math.min(1, p.minForce / deployed);
    for (const [cell, force] of Object.entries(p.deployed)) eff.push({ cell: Number(cell), wallet: p.wallet, faction: p.faction, force: force * k });
  }
  const totals = new Map<string, number>(); // `${cell}:${faction}` → summed force
  for (const e of eff) totals.set(`${e.cell}:${e.faction}`, (totals.get(`${e.cell}:${e.faction}`) ?? 0) + e.force);

  // 3. owner at the full hour
  const owners: Record<number, FactionId | null> = {};
  for (const c of cells) {
    if (c.capitalOf) {
      owners[c.id] = c.capitalOf;
      continue;
    }
    let best = 0;
    let tied: FactionId[] = [];
    for (const f of FACTION_IDS) {
      const s = effectiveForce(Math.floor(totals.get(`${c.id}:${f}`) ?? 0), DIMINISHING_THRESHOLD);
      if (s <= 0) continue;
      if (s > best) [best, tied] = [s, [f]];
      else if (s === best) tied.push(f);
    }
    const holder = c.ownerNow ?? null;
    owners[c.id] = tied.length === 0 ? null : tied.length === 1 ? tied[0] : holder && tied.includes(holder) ? holder : null;
  }

  // 4. holding time
  const share = new Map<string, number>(); // `${cell}:${faction}` → fraction of the hour
  for (const c of cells) {
    const marks = [{ minute: 0, owner: c.ownerAtStart }, ...(c.changes ?? []).filter((m) => m.minute > 0 && m.minute < 60)];
    marks.sort((a, b) => a.minute - b.minute);
    marks.forEach((m, i) => {
      const end = i + 1 < marks.length ? marks[i + 1].minute : 60;
      const owner = i === marks.length - 1 ? owners[c.id] : m.owner;
      if (!owner) return;
      const key = `${c.id}:${owner}`;
      share.set(key, (share.get(key) ?? 0) + (end - m.minute) / 60);
    });
  }

  // 5. Banner points, the outsider bonus
  const prev = Object.fromEntries(FACTION_IDS.map((f) => [f, seasonSoFar[f] ?? 0])) as Record<FactionId, number>;
  const low = Math.min(...FACTION_IDS.map((f) => prev[f]));
  const high = Math.max(...FACTION_IDS.map((f) => prev[f]));
  const outsider = low < high ? FACTION_IDS.filter((f) => prev[f] === low) : [];
  const points = Object.fromEntries(FACTION_IDS.map((f) => [f, 0])) as Record<FactionId, number>;
  for (const c of cells)
    for (const f of FACTION_IDS) points[f] += c.points * (share.get(`${c.id}:${f}`) ?? 0);
  for (const f of FACTION_IDS) points[f] = r2(points[f] * (outsider.includes(f) ? OUTSIDER_MULTIPLIER : 1));

  // 6. Renown
  const renown: Record<string, number> = {};
  const byId = new Map(cells.map((c) => [c.id, c]));
  for (const e of eff) {
    const c = byId.get(e.cell);
    const frac = share.get(`${e.cell}:${e.faction}`) ?? 0;
    const tot = totals.get(`${e.cell}:${e.faction}`) ?? 0;
    if (!c || c.points <= 0 || frac <= 0 || tot <= 0 || e.force <= 0) continue;
    renown[e.wallet] = (renown[e.wallet] ?? 0) + (c.points * frac * e.force) / tot;
  }

  // 7. Forage
  const forage: Record<string, number> = {};
  for (const c of cells) {
    if (!c.forager) continue;
    const e = eff.find((x) => x.cell === c.id && x.wallet === c.forager && x.force > 0);
    if (e && owners[c.id] === e.faction) forage[c.forager] = (forage[c.forager] ?? 0) + FORAGE_RENOWN;
  }
  for (const [w, v] of Object.entries(forage)) renown[w] = (renown[w] ?? 0) + v;
  for (const w of Object.keys(renown)) renown[w] = r2(renown[w]);

  return { points, owners, renown, forage, outsider };
}
