/** The title screen's book hotspot: where a part of the video lands under object-fit: cover. Run: npx tsx tests/cover.test.ts */
import assert from "node:assert/strict";
import { coverRect } from "../src/lib/coverRect";

const video = { width: 1920, height: 1080 };
const book = { x: 0.17, y: 0.45, w: 0.26, h: 0.35 };
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

// same shape as the video: no crop, plain scaling
let r = coverRect({ width: 960, height: 540 }, video, [0.5, 0.5], book);
close(r.left, 0.17 * 960);
close(r.top, 0.45 * 540);
close(r.width, 0.26 * 960);
close(r.height, 0.35 * 540);

// taller screen: the video fills the height, the sides are cropped (centred)
r = coverRect({ width: 1000, height: 1000 }, video, [0.5, 0.5], book);
const w = 1920 * (1000 / 1080);
close(r.left, (1000 - w) / 2 + 0.17 * w);
close(r.top, 450);
close(r.height, 350);

// object-position 0 %: the left edge stays, the crop is all on the right
r = coverRect({ width: 1000, height: 1000 }, video, [0, 0.5], book);
close(r.left, 0.17 * w);

// wider screen: the video fills the width, top and bottom are cropped
r = coverRect({ width: 2000, height: 600 }, video, [0.5, 0.5], book);
const h = 1080 * (2000 / 1920);
close(r.left, 340);
close(r.top, (600 - h) / 2 + 0.45 * h);
close(r.width, 520);

console.log("ok  the book hotspot follows the cover crop");
