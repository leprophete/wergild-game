/**
 * Terrain placement checks. Run: npx tsx tests/terrain.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BASE_CAMPS, TERRAIN_CELLS, TERRAIN_KINDS, WATCHTOWER_CELLS, WORLD_MASK } from "../src/lib/map/mask";

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log("ok  " + name);
};
const key = (x: number, y: number) => `${x},${y}`;
const all = TERRAIN_KINDS.flatMap((k) => TERRAIN_CELLS[k].map(([x, y]) => ({ k, x, y })));

test("every terrain mark stands on land (not sea, river or bridge)", () => {
  for (const { k, x, y } of all) assert.equal(WORLD_MASK[y][x], ".", `${k} at ${x},${y}`);
});

test("no cell carries two marks", () => {
  const seen = new Set<string>();
  for (const { k, x, y } of all) {
    assert.ok(!seen.has(key(x, y)), `${k} at ${x},${y} twice`);
    seen.add(key(x, y));
  }
});

test("no mark on a base camp or a watchtower", () => {
  const taken = new Set<string>(WATCHTOWER_CELLS.map(([x, y]) => key(x, y)));
  for (const b of Object.values(BASE_CAMPS)) for (const dx of [0, 1]) for (const dy of [0, 1]) taken.add(key(b.x + dx, b.y + dy));
  for (const { k, x, y } of all) assert.ok(!taken.has(key(x, y)), `${k} at ${x},${y}`);
});

test("the migration places the same terrain as mask.ts", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261203120000_banners_and_terrain.sql", import.meta.url), "utf8");
  const inSql = [...sql.matchAll(/\('(mine|fortress|marsh|ruins)', (\d+), (\d+)\)/g)].map((m) => `${m[1]}@${m[2]},${m[3]}`).sort();
  assert.deepEqual(inSql, all.map(({ k, x, y }) => `${k}@${x},${y}`).sort());
});

console.log(`\n${passed} terrain tests passed`);
