/** Fortress names: the word filter. Run: npx tsx tests/names.test.ts */
import assert from "node:assert/strict";
import { cleanFortressName, fortressNameProblem } from "../src/lib/game/names";

const ok = ["The Red Bastion", "Crow's Rest", "Saint-Aubin", "Dûn Ferrâ", "Old Grim"];
for (const n of ok) assert.equal(fortressNameProblem(n), null, n);
const refused = ["ab", "A".repeat(25), "Keep 42", "www.x.io", "F u c k Keep", "Sh1t Hold", "Pump Tower", "The Ass", "Hitler's Rest", "$OL Keep"];
for (const n of refused) assert.notEqual(fortressNameProblem(n), null, n);
assert.equal(cleanFortressName("  The   Red  Bastion "), "The Red Bastion");
// never too eager: words that merely contain a short refused word pass
for (const n of ["Bassington", "Consolation", "Peddler's Gate", "Grapevine Keep", "Torpedo Rock", "Unique Hold", "Essex", "Jewel Hall", "Spice Gate", "Canal Fort", "Pumpkin Hold", "Rugged Crag", "Dickens Hold", "Reputed Keep", "Cockatrice"])
  assert.equal(fortressNameProblem(n), null, n);
for (const n of ["Rape Hill", "The Pedo", "Jew Keep", "Pute Tower"]) assert.notEqual(fortressNameProblem(n), null, n);
console.log(`ok  ${ok.length} names pass, ${refused.length} are refused`);
