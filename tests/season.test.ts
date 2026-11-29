/**
 * Rules v2 — one simulated hour of play. Run: npx tsx tests/season.test.ts
 * scoreHour() (src/lib/game/score.ts) mirrors public.score_tick() step for step.
 *
 * Three made-up players:
 *   Alys  (The Goblins)  30 000 force, one wallet
 *   Bran  (The Wretches) 30 000 force, one wallet — snipes a cell at :50 with tokens bought at :49
 *   Corin (The Goblins)  50 000 force — played once from one wallet, once split over 5 wallets
 */
import assert from "node:assert/strict";
import { FORAGE_RENOWN, OUTSIDER_MULTIPLIER, SERF_MAX_SOLDIERS } from "../config/game";
import { bannerStrength, effectiveForce, isSerf } from "../src/lib/game/rules";
import { scoreHour, type HourCell, type HourPlayer } from "../src/lib/game/score";
import { standingOf } from "../src/lib/game/ranks";

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log("ok  " + name);
};
const sum = (o: Record<string, number>, keys: string[]) => Math.round(keys.reduce((s, k) => s + (o[k] ?? 0), 0) * 100) / 100;

// the map of the hour: 6 cells (cell 5 is a watchtower, 3 points)
const cells = (): HourCell[] => [
  { id: 0, points: 0, capitalOf: "goblins", ownerAtStart: "goblins", ownerNow: "goblins" },
  { id: 1, points: 1, ownerAtStart: "goblins", ownerNow: "goblins" },
  { id: 2, points: 1, ownerAtStart: "goblins", ownerNow: "goblins" },
  // taken by the Wretches at :20 with tokens held all hour (a real capture)
  { id: 3, points: 1, ownerAtStart: "goblins", changes: [{ minute: 20, owner: "wretches" }], ownerNow: "wretches" },
  // sniped by the Wretches at :50 with tokens bought at :49
  { id: 4, points: 1, ownerAtStart: "goblins", changes: [{ minute: 50, owner: "wretches" }], ownerNow: "wretches" },
  { id: 5, points: 3, ownerAtStart: "goblins", ownerNow: "goblins" },
];

const alys: HourPlayer = { wallet: "ALYS", faction: "goblins", minForce: 30_000, deployed: { 1: 10_000, 3: 5_000, 4: 5_000, 5: 10_000 } };
// Bran holds 30 000 at the full hour but only 20 000 all hour long: he bought 10 000 at :49
const bran: HourPlayer = { wallet: "BRAN", faction: "wretches", minForce: 20_000, deployed: { 3: 15_000, 4: 15_000 } };

// Corin: 50 000 force — 10 000 on cells 1, 2 and 5, 20 000 on cell 4 (the per-player cap per cell)
const corinOrders: Record<number, number> = { 1: 10_000, 2: 10_000, 4: 20_000, 5: 10_000 };
const corinOne: HourPlayer[] = [{ wallet: "CORIN", faction: "goblins", minForce: 50_000, deployed: { ...corinOrders } }];
// the same 50 000 split over 5 wallets of 10 000, placing the same totals on the same cells
const corinFive: HourPlayer[] = [
  { wallet: "CORIN-1", faction: "goblins", minForce: 10_000, deployed: { 1: 10_000 } },
  { wallet: "CORIN-2", faction: "goblins", minForce: 10_000, deployed: { 2: 10_000 } },
  { wallet: "CORIN-3", faction: "goblins", minForce: 10_000, deployed: { 4: 10_000 } },
  { wallet: "CORIN-4", faction: "goblins", minForce: 10_000, deployed: { 4: 10_000 } },
  { wallet: "CORIN-5", faction: "goblins", minForce: 10_000, deployed: { 5: 10_000 } },
];
const season = { goblins: 120, wretches: 80, knaves: 60, unburied: 90, changelings: 70 };

const one = scoreHour(cells(), [alys, bran, ...corinOne], season);
const five = scoreHour(cells(), [alys, bran, ...corinFive], season);

console.log("\nOne simulated hour — Banner points:", one.points);
console.log("Renown, Corin with one wallet:", one.renown);
console.log("Renown, Corin with five wallets:", five.renown, "\n");

test("splitting over 5 wallets: the same Banner points", () => {
  assert.deepEqual(five.points, one.points);
  assert.deepEqual(five.owners, one.owners);
});

test("splitting over 5 wallets: the same Renown for Corin, the same for the others", () => {
  assert.equal(sum(five.renown, corinFive.map((p) => p.wallet)), one.renown.CORIN);
  assert.equal(five.renown.ALYS, one.renown.ALYS);
  assert.equal(five.renown.BRAN, one.renown.BRAN);
});

test("diminishing on the Banner's total: 10 wallets × 10 000 weigh the same as 5 × 20 000", () => {
  const ten: HourPlayer[] = Array.from({ length: 10 }, (_, i) => ({ wallet: `G${i}`, faction: "goblins", minForce: 10_000, deployed: { 1: 10_000 } }));
  const five5: HourPlayer[] = Array.from({ length: 5 }, (_, i) => ({ wallet: `W${i}`, faction: "wretches", minForce: 20_000, deployed: { 1: 20_000 } }));
  // both Banners weigh effectiveForce(100 000) = 53 245: a tie, the holder keeps the cell
  assert.equal(bannerStrength(10 * 10_000), 53_245);
  assert.equal(bannerStrength(5 * 20_000), 53_245);
  const held = (owner: "goblins" | "wretches") =>
    scoreHour([{ id: 1, points: 1, ownerAtStart: owner, ownerNow: owner }], [...ten, ...five5]).owners[1];
  assert.equal(held("goblins"), "goblins");
  assert.equal(held("wretches"), "wretches");
  // (before rules v2, each 10 000 wallet counted in full and 10 wallets beat one 100 000 wallet)
  assert.ok(10 * effectiveForce(10_000) > effectiveForce(100_000));
});

test("the snipe at :50 scores nothing; the real capture at :20 scores 40/60", () => {
  // cell 4: Goblins held it :00–:50 (50/60); the last stretch goes to the owner from the lowest
  // forces: Bran's 10 000 bought at :49 do not count, the Goblins keep it → Goblins 60/60
  assert.equal(one.owners[4], "goblins");
  // cell 3: Goblins :00–:20 (20/60), Wretches :20–:60 (40/60), Bran's force held all hour
  assert.equal(one.owners[3], "wretches");
  // Goblins: cells 1, 2 (2) + cell 3 20/60 + cell 4 (1) + watchtower 3 = 6.33; the Capital 0
  assert.equal(one.points.goblins, 6.33);
  // Wretches: 40/60 of cell 3 = 0.67, ×1.5? no — the Knaves are last, not the Wretches
  assert.equal(one.points.wretches, 0.67);
});

test("the outsider: the Banner last in the season scores ×1.5", () => {
  assert.deepEqual(one.outsider, ["knaves"]);
  const r = scoreHour([{ id: 9, points: 1, ownerAtStart: "knaves", ownerNow: "knaves" }], [
    { wallet: "K", faction: "knaves", minForce: 100, deployed: { 9: 100 } },
  ], season);
  assert.equal(r.points.knaves, 1 * OUTSIDER_MULTIPLIER);
  // all level: nobody gets it
  assert.deepEqual(scoreHour([], [], {}).outsider, []);
});

test("Forage: only Serfs (1–9 soldiers); a foraged cell held at the full hour gives personal Renown", () => {
  assert.equal(SERF_MAX_SOLDIERS, 9);
  assert.ok(isSerf(1) && isSerf(9) && !isSerf(0) && !isSerf(10));
  // Serf by tokens and by soldiers agree: 9 999 tokens = 9 soldiers = Serf
  assert.equal(standingOf(9_999, false).rank?.id, "serf");
  assert.equal(standingOf(10_000, false).rank?.id, "levy");
  const r = scoreHour(
    [{ id: 7, points: 1, ownerAtStart: null, changes: [{ minute: 30, owner: "wretches" }], ownerNow: "wretches", forager: "SERF" }],
    [{ wallet: "SERF", faction: "wretches", minForce: 9, deployed: { 7: 9 } }],
  );
  assert.equal(r.forage.SERF, FORAGE_RENOWN);
  // 30/60 of the cell's point, plus the Forage Renown
  assert.equal(r.renown.SERF, 0.5 + FORAGE_RENOWN);
  assert.equal(r.points.wretches, 0.5);
});

test("Capitals: always their Banner's, never a point", () => {
  assert.equal(one.owners[0], "goblins");
  const r = scoreHour([{ id: 0, points: 0, capitalOf: "goblins", ownerAtStart: "goblins" }], [
    { wallet: "X", faction: "wretches", minForce: 99_999, deployed: { 0: 20_000 } },
  ]);
  assert.equal(r.owners[0], "goblins");
  assert.equal(r.points.goblins, 0);
});

console.log(`\n${passed} passed`);
