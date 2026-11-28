/**
 * Rule 2 — diminishing force. Run: npx tsx tests/force.test.ts
 * The same figures are checked in Postgres by supabase/tests/force_rules.sql: the expected
 * cases AND the two checksums below must match on both sides (same function, same results).
 */
import assert from "node:assert/strict";
import { DIMINISHING_COEF, DIMINISHING_THRESHOLD } from "../config/game";
import { effectiveForce, forceOf } from "../src/lib/game/rules";

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log("ok  " + name);
};

test("config: threshold 10 000, coef 100", () => {
  assert.equal(DIMINISHING_THRESHOLD, 10000);
  assert.equal(DIMINISHING_COEF, 100);
});

test("1 000 → 1 000, 10 000 → 10 000, 100 000 → 40 000, 1 000 000 → 109 498", () => {
  assert.equal(effectiveForce(1_000), 1_000);
  assert.equal(effectiveForce(10_000), 10_000);
  assert.equal(effectiveForce(100_000), 40_000);
  assert.equal(effectiveForce(1_000_000), 109_498);
});

test("0 and below stay at 0; the rule only starts above the threshold", () => {
  assert.equal(effectiveForce(0), 0);
  assert.equal(effectiveForce(-5), 0);
  assert.equal(effectiveForce(10_001), 10_100);
});

test("veteran multiplier first, then the diminishing rule", () => {
  // 50 000 soldiers held 30 days: F = 100 000 → 40 000
  assert.equal(forceOf(50_000, 30), 40_000);
  // 5 000 soldiers held 30 days: F = 10 000, untouched
  assert.equal(forceOf(5_000, 30), 10_000);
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
export const EXPECTED = { count: 285826, sum: 29586690676n, weighted: 14735225331534n };

test("parity checksums match the ones checked in Postgres", () => {
  const c = checksums();
  assert.equal(c.count, EXPECTED.count);
  assert.equal(c.sum, EXPECTED.sum);
  assert.equal(c.weighted, EXPECTED.weighted);
});

console.log(`\n${passed} passed`);
