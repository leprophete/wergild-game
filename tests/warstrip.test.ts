/**
 * The live war strip's figures (src/components/map/WarStrip.tsx). Run: npx tsx tests/warstrip.test.ts
 */
import assert from "node:assert/strict";
import { GRID_H, GRID_W } from "../config/game";
import { STATIC_CELLS } from "../src/lib/map/layout";
import { warFigures } from "../src/components/map/WarStrip";
import type { CellState } from "../src/lib/map/state";

const empty = (): CellState[] =>
  Array.from({ length: GRID_W * GRID_H }, (_, id) => ({ id, owner: null, forces: {}, mine: 0, wetUntil: null }));
const land = STATIC_CELLS.filter((c) => c.kind !== "blocked").map((c) => c.id);
let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log("ok  " + name);
};

test("an empty map: no force, no leader (the strip says the war has not begun)", () => {
  const f = warFigures({ cells: empty(), lastBattleAt: null });
  assert.equal(f.force, 0);
  assert.equal(f.leader, null);
});

test("force on the field = every Banner's force on every cell", () => {
  const c = empty();
  c[land[0]].forces = { wretches: 1200, goblins: 300 };
  c[land[1]].forces = { knaves: 40_000 };
  assert.equal(warFigures({ cells: c, lastBattleAt: null }).force, 41_500);
});

test("the leader is the Banner holding the most land, as a share of land cells (water excluded)", () => {
  const c = empty();
  const n = Math.round(land.length * 0.31);
  for (let i = 0; i < n; i++) c[land[i]].owner = "wretches";
  for (let i = n; i < n + 10; i++) c[land[i]].owner = "goblins";
  const water = STATIC_CELLS.find((s) => s.kind === "blocked");
  if (water) c[water.id].owner = "goblins"; // never counted
  const f = warFigures({ cells: c, lastBattleAt: null });
  assert.equal(f.leader?.faction, "wretches");
  assert.equal(Math.round(f.leader!.pct), 31);
});

console.log(`\n${passed} passed`);
