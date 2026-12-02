/**
 * The four terrain marks (mine, fortress, marsh, ruins), cut from the engraved sheet
 * public/map/terrain/masters/sheet.webp (one row of four, white or transparent background).
 * The paper white becomes transparent (soft, so the ink edges stay clean), each mark is trimmed
 * and written as public/map/terrain/{kind}.webp, 192 px high.
 *   node scripts/gen-terrain.mjs
 */
import sharp from "sharp";

const SHEET = "public/map/terrain/masters/sheet.webp";
const KINDS = ["mine", "fortress", "marsh", "ruins"];
const HEIGHT = 192;

const { data, info } = await sharp(SHEET).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: W, height: H } = info;
// paper → transparent: alpha falls as the pixel nears white
for (let i = 0; i < data.length; i += 4) {
  const lum = Math.min(data[i], data[i + 1], data[i + 2]);
  const a = Math.max(0, Math.min(1, (250 - lum) / 40));
  data[i + 3] = Math.round(data[i + 3] * a);
}
// columns with ink → the four marks
const inked = new Array(W).fill(false);
for (let x = 0; x < W; x++)
  for (let y = 0; y < H; y++)
    if (data[(y * W + x) * 4 + 3] > 40) {
      inked[x] = true;
      break;
    }
const runs = [];
for (let x = 0; x < W; x++) {
  if (!inked[x]) continue;
  let e = x;
  while (e + 1 < W && (inked[e + 1] || inked.slice(e + 1, e + 25).some(Boolean))) e++;
  runs.push([x, e]);
  x = e;
}
const marks = runs.filter(([a, b]) => b - a > 60).sort((p, q) => q[1] - q[0] - (p[1] - p[0])).slice(0, 4).sort((p, q) => p[0] - q[0]);
if (marks.length !== 4) throw new Error(`expected 4 marks, found ${marks.length}`);
const clean = sharp(data, { raw: { width: W, height: H, channels: 4 } });
const buf = await clean.png().toBuffer();
for (const [i, [a, b]] of marks.entries()) {
  const out = `public/map/terrain/${KINDS[i]}.webp`;
  const cut = await sharp(buf).extract({ left: a, top: 0, width: b - a + 1, height: H }).png().toBuffer();
  const trimmed = await sharp(cut).trim({ threshold: 1 }).png().toBuffer();
  await sharp(trimmed)
    .resize({ height: HEIGHT })
    .webp({ quality: 88, alphaQuality: 100 })
    .toFile(out);
  const m = await sharp(out).metadata();
  console.log(out, `${m.width}×${m.height}`);
}
