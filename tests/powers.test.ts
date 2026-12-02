/**
 * Rule 12 — terrain and Banner powers. Run: npx tsx tests/powers.test.ts
 * The same hour is played in Postgres by supabase/tests/powers_rules.sql: both must give the
 * numbers written here.
 *
 * Before the hour: The Changelings lead (10 points), the others have 5, the Unburied 0 (outsider).
 *   cell 1  a mine, held by the Goblins (100)
 *   cell 2  a fortress held by the Changelings (100), attacked by the Wretches (125)
 *   cell 3  taken from the Goblins by the Knaves at :40 (Knaves 200)
 *   cells 4–6  the three ruins, held by the Knaves (10 each)
 *   cell 7  a watchtower (3 points), held by the Knaves (10)
 * Bounties posted by the last tick: the Goblins' King on cells 3, the Changelings' on cell 2.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HORN_MULTIPLIER, KING_BOUNTY_RENOWN } from "../config/game";
import { FACTION_IDS, type FactionId } from "../src/lib/factions";
import { ageAfterBalance, cellPointsFor, hornNeeded, cellStrength, effectiveForce, openBanners, seasonLeader, type SeasonRules } from "../src/lib/game/rules";
import { blitzPodium, bountyCell, scoreHour, type Bounty, type HourCell, type HourPlayer } from "../src/lib/game/score";

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log("ok  " + name);
};

const ALL: SeasonRules = { terrain: true, powers: true };
const TERRAIN: SeasonRules = { terrain: true, powers: false };
const PLAIN: SeasonRules = { terrain: false, powers: false };

const cells = (): HourCell[] => [
  { id: 1, points: 1, terrain: "mine", ownerAtStart: "goblins", ownerNow: "goblins" },
  { id: 2, points: 1, terrain: "fortress", ownerAtStart: "changelings", ownerNow: "changelings" },
  { id: 3, points: 1, ownerAtStart: "goblins", changes: [{ minute: 40, owner: "knaves" }], ownerNow: "knaves" },
  { id: 4, points: 1, terrain: "ruins", ownerAtStart: "knaves", ownerNow: "knaves" },
  { id: 5, points: 1, terrain: "ruins", ownerAtStart: "knaves", ownerNow: "knaves" },
  { id: 6, points: 1, terrain: "ruins", ownerAtStart: "knaves", ownerNow: "knaves" },
  { id: 7, points: 3, watchtower: true, ownerAtStart: "knaves", ownerNow: "knaves" },
];
const players: HourPlayer[] = [
  { wallet: "G", faction: "goblins", minForce: 100, deployed: { 1: 100 } },
  { wallet: "CH", faction: "changelings", minForce: 100, deployed: { 2: 100 } },
  { wallet: "W", faction: "wretches", minForce: 125, deployed: { 2: 125 } },
  { wallet: "K", faction: "knaves", minForce: 240, deployed: { 3: 200, 4: 10, 5: 10, 6: 10, 7: 10 } },
];
const bounties: Bounty[] = [
  { faction: "goblins", cell: 3 },
  { faction: "changelings", cell: 2 },
  { faction: "knaves", cell: 4 },
];
const before: Partial<Record<FactionId, number>> = { changelings: 10, goblins: 5, knaves: 5, wretches: 5, unburied: 0 };

test("the season's leader: the one Banner on top; none if tied or nobody scored", () => {
  assert.equal(seasonLeader(before), "changelings");
  assert.equal(seasonLeader({ goblins: 5, knaves: 5 }), null);
  assert.equal(seasonLeader({}), null);
});

test("a fortress counts its holder ×1.5; the Wretches ×1.25 where the leader stands; each step floored", () => {
  const o = { faction: "changelings" as FactionId, owner: "changelings" as FactionId, terrain: "fortress" as const, leader: "changelings" as FactionId, leaderHere: true };
  assert.equal(cellStrength(100, { ...o, rules: TERRAIN }), 150);
  assert.equal(cellStrength(100, { ...o, rules: PLAIN }), 100);
  assert.equal(cellStrength(125, { ...o, faction: "wretches", rules: ALL }), 156);
  assert.equal(cellStrength(125, { ...o, faction: "wretches", rules: TERRAIN }), 125);
  assert.equal(cellStrength(125, { ...o, faction: "wretches", leaderHere: false, rules: ALL }), 125);
  // after the diminishing rule: 100 000 → 53 245, held fortress → 79 867
  assert.equal(cellStrength(100_000, { ...o, rules: TERRAIN }), Math.floor(effectiveForce(100_000) * 1.5));
  assert.equal(cellStrength(100_000, { ...o, rules: TERRAIN }), 79_867);
});

test("a mine ×2, ×3 for the Goblins with powers; the ruins double the holder's watchtowers", () => {
  const m = { terrain: "mine" as const, watchtower: false, ruinsHolder: null };
  assert.equal(cellPointsFor(1, { ...m, faction: "knaves", rules: ALL }), 2);
  assert.equal(cellPointsFor(1, { ...m, faction: "goblins", rules: ALL }), 3);
  assert.equal(cellPointsFor(1, { ...m, faction: "goblins", rules: TERRAIN }), 2);
  assert.equal(cellPointsFor(3, { ...m, faction: "goblins", rules: PLAIN }), 3);
  const t = { terrain: null, watchtower: true, ruinsHolder: "knaves" as FactionId };
  assert.equal(cellPointsFor(3, { ...t, faction: "knaves", rules: TERRAIN }), 6);
  assert.equal(cellPointsFor(3, { ...t, faction: "goblins", rules: TERRAIN }), 3);
});

test("one hour with terrain and powers", () => {
  const r = scoreHour(cells(), players, before, ALL);
  assert.equal(r.leader, "changelings");
  assert.equal(r.owners[2], "wretches", "the uprising (156) breaks the fortress (150)");
  assert.equal(r.ruinsHolder, "knaves");
  assert.deepEqual(r.raided, [3]);
  assert.deepEqual(r.outsider, ["unburied"]);
  // Goblins: their mine ×3. Wretches: the fortress. Knaves: the raid 1 + ruins 3 + watchtower 3×2
  assert.deepEqual(r.points, { goblins: 3, changelings: 0, knaves: 10, unburied: 0, wretches: 1 });
  assert.deepEqual(r.renown, { G: 3, W: 1, K: 10 });
});

test("the same hour with terrain only: the fortress holds, the Knaves share cell 3 with the Goblins", () => {
  const r = scoreHour(cells(), players, before, TERRAIN);
  assert.equal(r.owners[2], "changelings");
  assert.deepEqual(r.raided, []);
  // Goblins: mine 2 + 40 min of cell 3; Knaves: 20 min of cell 3 + ruins 3 + watchtower 6
  assert.deepEqual(r.points, { goblins: 2.67, changelings: 1, knaves: 9.33, unburied: 0, wretches: 0 });
});

test("the same hour with plain rules is the old game", () => {
  const r = scoreHour(cells(), players, before, PLAIN);
  assert.equal(r.owners[2], "wretches");
  assert.equal(r.ruinsHolder, null);
  assert.deepEqual(r.points, { goblins: 1.67, changelings: 0, knaves: 6.33, unburied: 0, wretches: 1 });
});

test("with three Banners open, the outsider is the last OPEN Banner, never a sealed one", () => {
  const b = { ...before, wretches: 2 };
  assert.deepEqual(scoreHour(cells(), players, b, ALL).outsider, ["unburied"], "all five open: the Unburied (0) are last");
  const r = scoreHour(cells(), players, b, { ...ALL, open: ["goblins", "knaves", "wretches"] });
  assert.deepEqual(r.outsider, ["wretches"]);
  assert.equal(r.points.wretches, 1.5);
});

test("the Unburied: fresh tokens dilute their seniority half as much", () => {
  assert.equal(ageAfterBalance(15, 100_000, 200_000), 7.5);
  assert.equal(ageAfterBalance(15, 100_000, 200_000, true), 11.25);
  assert.equal(ageAfterBalance(15, 200_000, 100_000, true), 15, "a sale never changes seniority");
});

test("the Kings' bounties: a King's cell taken from his Banner gives 50 Renown to the takers", () => {
  const r = scoreHour(cells(), players, before, ALL, { bounties });
  // cell 3 (Goblins → Knaves) and cell 2 (Changelings → Wretches) are claimed; cell 4 stays Knave
  assert.deepEqual(r.bountyClaims, [
    { cell: 2, faction: "wretches", from: "changelings" },
    { cell: 3, faction: "knaves", from: "goblins" },
  ]);
  assert.deepEqual(r.renown, { G: 3, W: 51, K: 60 });
  assert.deepEqual(r.points, scoreHour(cells(), players, before, ALL).points, "a bounty is Renown, never Banner points");
  const plain = scoreHour(cells(), players, before, TERRAIN, { bounties });
  assert.deepEqual(plain.bountyClaims, [], "no bounty without powers");
  assert.equal(bountyCell({ 3: 200, 4: 10, 7: 200 }), 3);
  assert.equal(bountyCell({ 3: 200, 4: 10 }, (c) => c === 3), 4, "never a Capital");
  assert.equal(bountyCell({}), null);
});

test("the war horn: an answered horn doubles its cell for its Banner only, with powers only", () => {
  const horned = () => cells().map((c) => (c.id === 1 || c.id === 7 ? { ...c, horns: ["goblins", "knaves"] as FactionId[] } : c));
  const r = scoreHour(horned(), players, before, ALL);
  // Goblins' mine 3 → 6; the Knaves' watchtower (ruins: 6) → 12
  assert.deepEqual(r.points, { goblins: 6, changelings: 0, knaves: 16, unburied: 0, wretches: 1 });
  assert.deepEqual(r.renown, { G: 6, W: 1, K: 16 });
  assert.deepEqual(scoreHour(horned(), players, before, TERRAIN).points, scoreHour(cells(), players, before, TERRAIN).points);
  assert.equal(HORN_MULTIPLIER, 2);
  // 5 to answer, or a fifth of the active members if fewer; never under 2
  assert.deepEqual([0, 3, 10, 11, 20, 25, 100].map(hornNeeded), [2, 2, 2, 3, 4, 5, 5]);
});

test("the Weekend Blitz: the Renown won on its cells, ranked apart; its podium", () => {
  const r = scoreHour(cells(), players, before, ALL, { bounties, blitz: [1, 2, 3] });
  assert.deepEqual(r.blitz, { G: 3, W: 1, K: 1 }, "cells 1–3 only, never the bounty");
  assert.deepEqual(blitzPodium(r.blitz), [
    { wallet: "G", renown: 3, rank: 1 },
    { wallet: "K", renown: 1, rank: 2 },
    { wallet: "W", renown: 1, rank: 3 },
  ]);
  assert.deepEqual(blitzPodium(r.blitz, (w) => w === "G").map((p) => p.wallet), ["K", "W"]);
});

test("the migration pays the bounty of config/game.ts", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261203120000_banners_and_terrain.sql", import.meta.url), "utf8");
  assert.match(sql, new RegExp(`v_bounty_renown constant numeric := ${KING_BOUNTY_RENOWN};`));
  assert.match(sql, /then 2 else 1 end\) -- HORN_MULTIPLIER/);
});

test("Banners open step by step", () => {
  assert.deepEqual(openBanners(0), ["goblins", "knaves", "wretches"]);
  assert.deepEqual(openBanners(150), ["goblins", "knaves", "unburied", "wretches"]);
  assert.deepEqual(openBanners(300), [...FACTION_IDS]);
});

console.log(`\n${passed} powers tests passed`);
