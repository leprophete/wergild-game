/**
 * Rule 2 — diminishing force. Run: npx tsx tests/force.test.ts
 * The same figures are checked in Postgres by supabase/tests/force_rules.sql: the expected
 * cases AND the two checksums below must match on both sides (same function, same results).
 */
import assert from "node:assert/strict";
import { DIMINISHING_THRESHOLD } from "../config/game";
import { bannerStrength, effectiveForce, forceOf } from "../src/lib/game/rules";

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log("ok  " + name);
};

test("config: threshold 10 000", () => {
  assert.equal(DIMINISHING_THRESHOLD, 10000);
});

test("1 000 → 1 000, 10 000 → 10 000, 100 000 → 53 245, 1 000 000 → 190 000", () => {
  assert.equal(effectiveForce(1_000), 1_000);
  assert.equal(effectiveForce(10_000), 10_000);
  assert.equal(effectiveForce(100_000), 53_245);
  assert.equal(effectiveForce(1_000_000), 190_000);
});

test("0 and below stay at 0; the rule only starts above the threshold", () => {
  assert.equal(effectiveForce(0), 0);
  assert.equal(effectiveForce(-5), 0);
  assert.equal(effectiveForce(10_001), 10_000);
});

test("a player's force is linear; the diminishing rule is on a Banner's total per cell", () => {
  // 50 000 soldiers held 30 days: force 100 000 (linear, rules v2)
  assert.equal(forceOf(50_000, 30), 100_000);
  assert.equal(forceOf(5_000, 30), 10_000);
  // ten wallets of 10 000 on one cell weigh exactly one Banner total of 100 000
  assert.equal(bannerStrength(10 * 10_000), 53_245);
  assert.equal(bannerStrength(10 * 10_000), effectiveForce(100_000));
});

test("never above the real force, from 0 to 1 000 000", () => {
  for (let f = 0; f <= 1_000_000; f++) {
    const e = effectiveForce(f);
    assert.ok(e <= f, `effectiveForce(${f}) = ${e} > ${f}`);
  }
});

test("never decreasing", () => {
  let prev = -1;
  for (let f = 0; f <= 300_000; f++) {
    const e = effectiveForce(f);
    assert.ok(e >= prev, `effectiveForce(${f}) = ${e} < ${prev}`);
    prev = e;
  }
});

// Parity with Postgres: the same sample, the same two checksums (see force_rules.sql).
// sample = every 7th value from 0 to 2 000 000, plus every value from 9 990 to 10 100
export function checksums() {
  const sample: number[] = [];
  for (let f = 0; f <= 2_000_000; f += 7) sample.push(f);
  for (let f = 9_990; f <= 10_100; f++) sample.push(f);
  let sum = 0n;
  let weighted = 0n;
  for (const f of sample) {
    const e = BigInt(effectiveForce(f));
    sum += e;
    weighted += e * BigInt(f % 997);
  }
  return { count: sample.length, sum, weighted };
}
export const EXPECTED = { count: 285826, sum: 51021070577n, weighted: 25410830844886n };

test("parity checksums match the ones checked in Postgres", () => {
  const c = checksums();
  assert.equal(c.count, EXPECTED.count);
  assert.equal(c.sum, EXPECTED.sum);
  assert.equal(c.weighted, EXPECTED.weighted);
});

console.log(`\n${passed} passed`);
