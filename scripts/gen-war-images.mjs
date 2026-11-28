// The War map's toned illustration, made once instead of on every repaint: each image of the
// pyramid (world@1x, world@2x, tiles/4x) desaturated to 40 % and multiplied by a warm parchment
// (≈ CSS sepia(0.5) saturate(0.4) brightness(0.9)), written next to it with a "war" name:
//   public/map/world-war@1x.webp, world-war@2x.webp, tiles-war/4x/{col}_{row}.webp
// Usage (after gen-map-images.mjs): node scripts/gen-war-images.mjs
import { mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const dir = path.resolve("public/map");
const tone = (src, dst, q) =>
  sharp(src)
    .modulate({ saturation: 0.4 })
    .linear([236 / 255, 218 / 255, 188 / 255], [0, 0, 0])
    .webp({ quality: q, effort: 5 })
    .toFile(dst);

for (const [a, b, q] of [
  ["world@1x.webp", "world-war@1x.webp", 82],
  ["world@2x.webp", "world-war@2x.webp", 80],
]) {
  await tone(path.join(dir, a), path.join(dir, b), q);
  console.log(b);
}
const from = path.join(dir, "tiles", "4x");
const to = path.join(dir, "tiles-war", "4x");
await rm(to, { recursive: true, force: true });
await mkdir(to, { recursive: true });
for (const f of (await readdir(from)).filter((f) => f.endsWith(".webp"))) await tone(path.join(from, f), path.join(to, f), 82);
console.log("tiles-war/4x done");
