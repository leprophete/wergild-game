// Generates public/ornaments/web/leather.webp: a small, seamless tile of dark tooled leather
// for the map page background (repeated in CSS, the vignette is a CSS gradient on top).
// Periodic value noise in a few octaves (mottling), fine grain, and a few soft creases.
// Usage: node scripts/gen-leather.mjs
import sharp from "sharp";

const N = 512; // tile size (px)
let seed = 7;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

/** periodic value noise: a lattice of `p` × `p` random values, wrapped, smoothly interpolated */
function lattice(p) {
  const g = Float32Array.from({ length: p * p }, rnd);
  const s = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const fx = (x / N) * p, fy = (y / N) * p;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = s(fx - x0), ty = s(fy - y0);
    const at = (i, j) => g[((j % p) + p) % p * p + (((i % p) + p) % p)];
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
    return a + (b - a) * ty;
  };
}
const octaves = [lattice(4), lattice(8), lattice(16), lattice(32), lattice(64)];
const weights = [0.3, 0.26, 0.2, 0.14, 0.1];

// pebbled grain: periodic cellular noise (distance to the nearest of jittered points)
const P = 72; // pebbles per side
const pts = Float32Array.from({ length: P * P * 2 }, rnd);
function pebble(x, y) {
  const fx = (x / N) * P, fy = (y / N) * P;
  const ix = Math.floor(fx), iy = Math.floor(fy);
  let d1 = 9, d2 = 9;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const cx = ix + i, cy = iy + j;
      const k = ((((cy % P) + P) % P) * P + (((cx % P) + P) % P)) * 2;
      const dx = cx + pts[k] - fx, dy = cy + pts[k + 1] - fy;
      const d = dx * dx + dy * dy;
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
  return Math.sqrt(d2) - Math.sqrt(d1); // 0 on the seams between pebbles
}
const pores = lattice(96);
// creases: thin ridges of a low-frequency noise (|n - 0.5| close to 0)
const creaseA = lattice(5);
const creaseB = lattice(9);

const out = Buffer.alloc(N * N * 3);
for (let y = 0; y < N; y++)
  for (let x = 0; x < N; x++) {
    let m = 0;
    for (let k = 0; k < octaves.length; k++) m += octaves[k](x, y) * weights[k];
    const seam = Math.min(1, pebble(x, y) / 0.35); // 0 seam .. 1 pebble centre
    const grain = rnd() * 0.05 + pores(x, y) * 0.06 + seam * 0.24;
    const c1 = Math.exp(-((creaseA(x, y) - 0.5) ** 2) / 0.0009);
    const c2 = Math.exp(-((creaseB(x, y) - 0.5) ** 2) / 0.0006);
    // light 0..1: mottled, a touch of grain, creases a bit darker
    const l = Math.max(0, Math.min(1, 0.26 + (m - 0.5) * 1.1 + grain - 0.08 - c1 * 0.1 - c2 * 0.06));
    // dark brown leather: #120c08 (shadow) .. #3a2818 (light)
    const i = (y * N + x) * 3;
    out[i] = 18 + l * 44;
    out[i + 1] = 12 + l * 30;
    out[i + 2] = 8 + l * 16;
  }

const info = await sharp(out, { raw: { width: N, height: N, channels: 3 } })
  .webp({ quality: 90, smartSubsample: true })
  .toFile("public/ornaments/web/leather.webp");
console.log("leather.webp", info.width, "×", info.height, Math.round(info.size / 1024), "KB");
