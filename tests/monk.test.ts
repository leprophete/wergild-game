/**
 * The Monk's Chronicle — lines written from real facts only. Run: npx tsx tests/monk.test.ts
 */
import assert from "node:assert/strict";
import { MONK_X_ENABLED } from "../config/game";
import { monkBanner, monkLine, monkStamp, monkWallet, postMonkLine, type MonkFacts } from "../src/lib/game/monk";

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

  await test("a King's bounty claimed: the cell, the King cut, the Renown from the facts", () => {
    const line = monkLine({
      hour: "2026-12-08T23:00:00Z",
      taken: { knaves: 1 },
      bounty_claims: [{ faction: "knaves", from: "goblins", king: W2, x: 2, y: 0, renown: 50 }],
      leader: null,
    });
    console.log("   " + line);
    assert.match(line, /The Knaves took A-3 from under the King 9aB…c1 of The Goblins, and shared the bounty of 50 Renown\./);
    assert.ok(!line.includes(W2));
  });

  await test("a war horn answered", () => {
    const line = monkLine({ hour: "2026-12-08T23:00:00Z", taken: {}, horns: [{ faction: "goblins", x: 17, y: 9, rallied: 5, hours: 6 }], leader: null });
    console.log("   " + line);
    assert.match(line, /The war horn of The Goblins sounded over J-18; five answered, and the field scores double for them six hours\./);
  });

  await test("the Blitz's podium", () => {
    const line = monkLine({
      hour: "2026-12-13T16:00:00Z",
      taken: {},
      blitz_podium: [
        { wallet: W1, faction: "knaves", rank: 1, renown: 412.5 },
        { wallet: W2, faction: "goblins", rank: 2, renown: 300 },
      ],
      leader: null,
    });
    console.log("   " + line);
    assert.match(line, /The Blitz is over; first was 7xQ…f2 of The Knaves \(412\.5 Renown\), then 9aB…c1 of The Goblins \(300 Renown\)\./);
  });

  await test("a quiet hour", () => {
    const line = monkLine({ hour: "2026-12-08T23:00:00Z", taken: {}, leader: null });
    console.log("   " + line);
    assert.equal(line, "At midnight, no field changed hands. No Banner has yet scored.");
  });

  await test("Season 0 (captures not recorded): only who scored, no made-up conquest", () => {
    const line = monkLine({ hour: "2026-11-23T15:00:00Z", points: { wretches: 210, goblins: 180 }, leader: { faction: "wretches", points: 63711 } });
    console.log("   " + line);
    assert.equal(line, "At the sixteenth hour, The Wretches scored most, with 210 points. The Wretches lead the realm with 63,711 points.");
    assert.ok(!line.includes("field"));
  });

  await test("the stamp: Hora in Roman numerals, Day counted from the season's opening", () => {
    const start = Date.parse("2026-12-07T17:00:00Z");
    // the hour 16:00–17:00 on Dec 9 rings at 17:00 → end of Day II
    assert.equal(monkStamp("2026-12-09T16:00:00Z", start), "Hora XVII · Day II");
    assert.equal(monkStamp("2026-12-09T17:00:00Z", start), "Hora XVIII · Day III");
    assert.equal(monkStamp("2026-12-07T17:00:00Z", start), "Hora XVIII · Day I");
    assert.equal(monkStamp("2026-12-07T23:00:00Z", start), "Hora XXIV · Day I");
  });

  await test("the entry's Banner: most fields taken, else most points", () => {
    assert.equal(monkBanner(busy), "goblins");
    assert.equal(monkBanner({ hour: busy.hour, taken: {}, points: { knaves: 2, wretches: 5 } }), "wretches");
    assert.equal(monkBanner({ hour: busy.hour, taken: {} }), null);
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
