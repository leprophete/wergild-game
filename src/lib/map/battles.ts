import { CONTESTED_GAP_PCT, GRID_W } from "@config/game";
import { FACTIONS, FACTION_BY_ID, type FactionId } from "@/lib/factions";
import { STATIC_CELLS, neighbors } from "./layout";
import { CELL, PLACE_NAMES, trulyContested } from "./render";
import { rankedForces, type CellState } from "./state";

/**
 * War mode, the battles (display only: the score never reads this).
 * A battle = disputed cells (top two Banners within CONTESTED_GAP_PCT) that touch each other and
 * are disputed by the same two Banners. Only the most intense are shown, each as a front line
 * across its cells and one marker at its centre.
 */
export interface Battle {
  /** stable while the same cells fight: the smallest cell id */
  id: number;
  /** the two Banners, the stronger first */
  a: FactionId;
  b: FactionId;
  cells: number[];
  forceA: number;
  forceB: number;
  /** (stronger − weaker) / stronger, 0 … CONTESTED_GAP_PCT/100 */
  gap: number;
  intensity: number;
  name: string;
  /** the front line, world units: an irregular SVG path across the disputed cells */
  path: string;
  /** points along the front (world units), for the embers */
  along: [number, number][];
  /** the marker's place (world units) */
  center: [number, number];
}

type Pt = [number, number];
const centre = (id: number): Pt => [((id % GRID_W) + 0.5) * CELL, (Math.floor(id / GRID_W) + 0.5) * CELL];

/** Smooth pseudo-noise in [-1, 1], stable for a given seed. */
const noise = (s: number, seed: number) => (Math.sin(s * 1.7 + seed) + 0.5 * Math.sin(s * 4.1 + seed * 2.3)) / 1.5;

/** Places a battle can be named after: land names only (no sea, no river). */
const LAND_PLACES = PLACE_NAMES.filter((p) => !/Grey Deep|Sorrow Sound|River/.test(p.text));
const ofName = (t: string) => t.replace(/^The /, "the ");

const ORDINAL = ["", "Second ", "Third "];

export function computeBattles(cells: CellState[], limit = 3): Battle[] {
  // 1. the disputed cells, by their pair of Banners
  const pairOf = new Map<number, string>();
  for (const c of cells) {
    if (STATIC_CELLS[c.id]?.terrain === "water" || !trulyContested(c)) continue;
    const r = rankedForces(c);
    pairOf.set(c.id, [r[0].faction, r[1].faction].sort().join("|"));
  }
  // 2. groups of touching cells with the same pair
  const seen = new Set<number>();
  const groups: { pair: string; cells: number[] }[] = [];
  for (const [id, pair] of pairOf) {
    if (seen.has(id)) continue;
    const g: number[] = [];
    const stack = [id];
    seen.add(id);
    while (stack.length) {
      const k = stack.pop()!;
      g.push(k);
      for (const n of neighbors(k))
        if (!seen.has(n) && pairOf.get(n) === pair) {
          seen.add(n);
          stack.push(n);
        }
    }
    groups.push({ pair, cells: g.sort((x, y) => x - y) });
  }

  // where each Banner's land lies (its held cells' centroid): the front runs across that line
  const land = new Map<FactionId, Pt>();
  for (const f of FACTIONS) {
    let sx = 0, sy = 0, n = 0;
    for (const c of cells)
      if (c.owner === f.id) {
        const [x, y] = centre(c.id);
        sx += x; sy += y; n++;
      }
    land.set(f.id, n ? [sx / n, sy / n] : centre(f.base.y * GRID_W + f.base.x));
  }

  const battles = groups.map((g): Battle => {
    const [p1, p2] = g.pair.split("|") as FactionId[];
    let f1 = 0, f2 = 0;
    for (const id of g.cells) {
      f1 += cells[id].forces[p1] ?? 0;
      f2 += cells[id].forces[p2] ?? 0;
    }
    const [a, b, forceA, forceB] = f1 >= f2 ? [p1, p2, f1, f2] : [p2, p1, f2, f1];
    const gap = forceA > 0 ? (forceA - forceB) / forceA : 0;
    const closeness = 1 - Math.min(1, gap / (CONTESTED_GAP_PCT / 100));
    const intensity = (forceA + forceB) * (0.5 + closeness) * Math.sqrt(g.cells.length);
    const pts = g.cells.map(centre);
    const center: Pt = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
    return { id: g.cells[0], a, b, cells: g.cells, forceA, forceB, gap, intensity, name: "", center, ...frontLine(pts, land.get(a)!, land.get(b)!, g.cells[0]) };
  });

  const top = battles.sort((x, y) => y.intensity - x.intensity || x.id - y.id).slice(0, limit);
  // 3. names: a siege near a Banner's homeland, a battle elsewhere (named after the nearest place)
  const used = new Map<string, number>();
  for (const bt of top) {
    let base = "";
    for (const f of [bt.a, bt.b]) {
      const camp = FACTION_BY_ID[f].base;
      if (bt.cells.some((id) => Math.max(Math.abs((id % GRID_W) - camp.x - 0.5), Math.abs(Math.floor(id / GRID_W) - camp.y - 0.5)) <= 3))
        base = `Siege of ${ofName(FACTION_BY_ID[f].homeland)}`;
    }
    if (!base) {
      const [x, y] = bt.center;
      const near = LAND_PLACES.reduce((m, p) => (Math.hypot(p.x * CELL - x, p.y * CELL - y) < Math.hypot(m.x * CELL - x, m.y * CELL - y) ? p : m));
      base = `Battle of ${ofName(near.text)}`;
    }
    const k = used.get(base) ?? 0;
    used.set(base, k + 1);
    bt.name = `The ${ORDINAL[Math.min(k, 2)]}${base}`;
  }
  return top;
}

/**
 * The front: across the disputed cells, perpendicular to the line from one Banner's land to the
 * other's, roughened with a little noise so it reads as drawn by hand.
 */
function frontLine(pts: Pt[], landA: Pt, landB: Pt, seed: number): { path: string; along: Pt[] } {
  let dx = landB[0] - landA[0];
  let dy = landB[1] - landA[1];
  const len = Math.hypot(dx, dy) || 1;
  dx /= len;
  dy /= len;
  const ux = -dy; // along the front
  const uy = dx;
  const o = pts[0];
  // project, bin along the front (one bin per cell), average across it
  const bins = new Map<number, { t: number; s: number; n: number }>();
  for (const [x, y] of pts) {
    const t = (x - o[0]) * ux + (y - o[1]) * uy;
    const s = (x - o[0]) * dx + (y - o[1]) * dy;
    const k = Math.round(t / CELL);
    const e = bins.get(k) ?? { t: 0, s: 0, n: 0 };
    e.t += t; e.s += s; e.n++;
    bins.set(k, e);
  }
  const spine = [...bins.values()].map((e) => [e.t / e.n, e.s / e.n]).sort((p, q) => p[0] - q[0]);
  // reach a little beyond the end cells
  const first = spine[0];
  const last = spine[spine.length - 1];
  spine.unshift([first[0] - CELL * 0.6, first[1]]);
  spine.push([last[0] + CELL * 0.6, last[1]]);
  const world = (t: number, s: number): Pt => [o[0] + ux * t + dx * s, o[1] + uy * t + dy * s];
  // subdivide and roughen
  const out: Pt[] = [];
  let run = 0;
  for (let i = 0; i < spine.length - 1; i++) {
    const [t0, s0] = spine[i];
    const [t1, s1] = spine[i + 1];
    const steps = Math.max(2, Math.round(Math.abs(t1 - t0) / (CELL / 4)));
    for (let k = 0; k < steps; k++) {
      const f = k / steps;
      const t = t0 + (t1 - t0) * f;
      run += 1;
      out.push(world(t, s0 + (s1 - s0) * f + noise(run, seed) * CELL * 0.05));
    }
  }
  out.push(world(spine[spine.length - 1][0], spine[spine.length - 1][1]));
  const path = out.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  return { path, along: out };
}

/** War mode, the advance arrows: where each Banner took ground in the last hour. */
export interface Advance {
  faction: FactionId;
  /** SVG path (world units): a quadratic curve from its land to the cells it took */
  path: string;
  cells: number[];
}

export function computeAdvances(cells: CellState[], taken: { faction: FactionId; cell: number }[]): Advance[] {
  const out: Advance[] = [];
  for (const f of FACTIONS) {
    // still held by the taker
    const mine = [...new Set(taken.filter((t) => t.faction === f.id && cells[t.cell]?.owner === f.id).map((t) => t.cell))];
    if (!mine.length) continue;
    // the largest cluster of takings (within 3 cells of each other)
    const left = new Set(mine);
    let best: number[] = [];
    while (left.size) {
      const seed = left.values().next().value as number;
      const g = [seed];
      left.delete(seed);
      for (let i = 0; i < g.length; i++)
        for (const o of [...left]) {
          const d = Math.max(Math.abs((o % GRID_W) - (g[i] % GRID_W)), Math.abs(Math.floor(o / GRID_W) - Math.floor(g[i] / GRID_W)));
          if (d <= 3) {
            g.push(o);
            left.delete(o);
          }
        }
      if (g.length > best.length) best = g;
    }
    const tp = best.map(centre);
    const target: Pt = [tp.reduce((s, p) => s + p[0], 0) / tp.length, tp.reduce((s, p) => s + p[1], 0) / tp.length];
    // the land it came from: its own cells nearby (not the new ones), else its base camp
    const takenSet = new Set(mine);
    const near = cells.filter((c) => c.owner === f.id && !takenSet.has(c.id) && Math.hypot(centre(c.id)[0] - target[0], centre(c.id)[1] - target[1]) <= CELL * 6);
    let from: Pt;
    if (near.length) {
      const np = near.map((c) => centre(c.id));
      from = [np.reduce((s, p) => s + p[0], 0) / np.length, np.reduce((s, p) => s + p[1], 0) / np.length];
    } else from = centre(f.base.y * GRID_W + f.base.x);
    // at least two cells long, so the arrow reads
    let vx = target[0] - from[0];
    let vy = target[1] - from[1];
    let d = Math.hypot(vx, vy);
    if (d < CELL * 2.2) {
      const k = d > 1 ? (CELL * 2.2) / d : 0;
      if (!k) {
        vx = -CELL * 2.2;
        vy = 0;
      } else {
        vx *= k;
        vy *= k;
      }
      from = [target[0] - vx, target[1] - vy];
      d = CELL * 2.2;
    }
    // stop a little before the target; bend to the side
    const end: Pt = [target[0] - (vx / d) * CELL * 0.35, target[1] - (vy / d) * CELL * 0.35];
    const ctrl: Pt = [(from[0] + end[0]) / 2 - (vy / d) * d * 0.28, (from[1] + end[1]) / 2 + (vx / d) * d * 0.28];
    out.push({
      faction: f.id,
      cells: best,
      path: `M${from[0].toFixed(1)} ${from[1].toFixed(1)} Q${ctrl[0].toFixed(1)} ${ctrl[1].toFixed(1)} ${end[0].toFixed(1)} ${end[1].toFixed(1)}`,
    });
  }
  return out;
}
