/**
 * The Monk's Chronicle — lines written from real facts only. Run: npx tsx tests/monk.test.ts
 */
import assert from "node:assert/strict";
import { MONK_X_ENABLED } from "../config/game";
import { monkLine, monkWallet, postMonkLine, type MonkFacts } from "../src/lib/game/monk";

let passed = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  await fn();
  passed++;
  console.log("ok  " + name);
};

const W1 = "7xQpLmNoPqRsTuVwXyZaBcDeFgHiJkf2";
const W2 = "9aBcDeFgHiJkLmNoPqRsTuVwXyZ12c1";
const busy: MonkFacts = {
  hour: "2026-12-08T14:00:00Z",
  taken: { goblins: 4, wretches: 1 },
  battles: [["goblins", "wretches", 3]],
  points: { goblins: 31.5, wretches: 12, knaves: 3, unburied: 9, changelings: 4.5 },
  outsider: ["knaves"],
  best: { wallet: W1, faction: "knaves", renown: 3.5 },
  kings: { unburied: W2 },
  new_kings: [{ faction: "unburied", wallet: W2 }],
  leader: { faction: "goblins", points: 120 },
};

(async () => {
  await test("wallets are cut: 7xQ…f2", () => {
    assert.equal(monkWallet(W1), "7xQ…f2");
    assert.ok(!monkLine(busy).includes(W1));
  });

  await test("a busy hour: every fact, nothing else", () => {
    const line = monkLine(busy);
    console.log("   " + line);
    assert.match(line, /^At the fifteenth hour, The Goblins claimed four fields, three of them won from The Wretches; The Wretches took one field\./);
    assert.match(line, /Most renowned was 7xQ…f2 of The Knaves, with 3\.5 Renown\./);
    assert.match(line, /A new King is hailed among The Unburied: 9aB…c1\./);
    assert.match(line, /The Knaves, last of all, scored half again their due\./);
    assert.match(line, /The Goblins lead the realm with 120 points\./);
    // no number that is not in the facts
    const numbers = line.replace(/\S+…\S+/g, "").match(/\d+(\.\d+)?/g) ?? [];
    assert.deepEqual(numbers, ["3.5", "120"]);
  });

  await test("a quiet hour", () => {
    const line = monkLine({ hour: "2026-12-08T23:00:00Z", leader: null });
    console.log("   " + line);
    assert.equal(line, "At midnight, no field changed hands. No Banner has yet scored.");
  });

  await test("the same facts always give the same line", () => {
    assert.equal(monkLine(busy), monkLine(JSON.parse(JSON.stringify(busy))));
  });

  await test("posting on X is off by default and does nothing", async () => {
    assert.equal(MONK_X_ENABLED, false);
    let called = false;
    const fake = (async () => {
      called = true;
      return new Response("{}");
    }) as unknown as typeof fetch;
    assert.equal(await postMonkLine("x", { enabled: MONK_X_ENABLED, token: "t", fetchImpl: fake }), false);
    assert.equal(called, false);
    assert.equal(await postMonkLine("x", { enabled: true, token: "t", fetchImpl: fake }), true);
  });

  console.log(`\n${passed} passed`);
})();
