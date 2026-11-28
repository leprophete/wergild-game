import { FACTIONS, type FactionId } from "@/lib/factions";
import { MAX_FORCE_PER_CELL } from "@config/game";
import { STATIC_CELLS, neighbors } from "./layout";
import { resolveOwner, type CellState } from "./state";

/**
 * Demo only (/map?demo&war): bot Banners wage war on the demo map so the animations can be
 * watched without a live season. Same rules as the server (adjacency, base camps, per-cell cap,
 * strongest Banner owns, tie keeps the holder); the moves themselves are random.
 */
export function warMove(cells: CellState[]): { cells: CellState[]; cell: number; faction: FactionId; from: FactionId | null; took: boolean } | null {
  for (let tries = 0; tries < 12; tries++) {
    const faction = FACTIONS[Math.floor(Math.random() * FACTIONS.length)].id;
    const targets: number[] = [];
    for (const c of cells) {
      const st = STATIC_CELLS[c.id];
      if (st.kind === "blocked" || st.baseOf || c.owner === faction) continue;
      if (neighbors(c.id).some((n) => cells[n].owner === faction)) targets.push(c.id);
    }
    if (!targets.length) continue;
    // a watchtower is worth 3: the bots like them
    const pick = () => targets[Math.floor(Math.random() * targets.length)];
    let id = pick();
    for (let k = 0; k < 3 && STATIC_CELLS[id].kind !== "bonus"; k++) {
      const alt = pick();
      if (STATIC_CELLS[alt].kind === "bonus") id = alt;
    }
    const c = cells[id];
    const mine = c.forces[faction] ?? 0;
    const strongest = Math.max(0, ...Object.entries(c.forces).filter(([f]) => f !== faction).map(([, v]) => v ?? 0));
    // most attacks break through; some fall a little short (the cell turns contested)
    const short = Math.random() < 0.25;
    const amount = Math.round(Math.max(60, strongest - mine) * (short ? 0.8 + Math.random() * 0.15 : 1.05 + Math.random() * 0.35)) + (short ? 0 : 1);
    if (mine + amount > MAX_FORCE_PER_CELL * 3) continue;
    const forces = { ...c.forces, [faction]: mine + amount };
    const owner = resolveOwner(c.owner, forces);
    const out = cells.slice();
    out[id] = { ...c, forces, owner };
    return { cells: out, cell: id, faction, from: c.owner, took: owner === faction && c.owner !== faction };
  }
  return null;
}
