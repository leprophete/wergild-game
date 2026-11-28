// The Champion's figures, from two sheets of three (transparent background, the Banner's parts
// painted in flat magenta): low ranks (Serf, Levy, Man-at-arms) and high ranks (Knight, Lord, King).
// For each figure it writes, in public/champions/:
//   N-rank.webp       the figure on a transparent background, its magenta parts turned to a
//                     light grey that keeps their shading
//   N-rank-mask.webp  where the magenta was (alpha): the page fills it with the Banner's colour
//                     (CSS var --banner, multiplied over the grey), so one image serves all five
// Usage: node scripts/gen-champions.mjs <low-sheet> <high-sheet>
import { mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const [low, high] = process.argv.slice(2);
if (!low || !high) throw new Error("usage: node scripts/gen-champions.mjs <low-sheet> <high-sheet>");
const out = path.resolve("public/champions");
await mkdir(out, { recursive: true });
const MAX_H = 720;

async function sheet(file, names) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info;
  const px = (i) => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
  const alpha = (i) => data[i * 4 + 3];
  // 1. the background: the sheet's own transparency
  const bg = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) bg[i] = alpha(i) < 12 ? 1 : 0;
  // 2. the figures: connected parts of the foreground, the three largest; crumbs go to the nearest
  const label = new Int32Array(W * H).fill(-1);
  const parts = [];
  for (let s = 0; s < W * H; s++) {
    if (bg[s] || label[s] >= 0) continue;
    const id = parts.length;
    const p = { n: 0, x0: W, y0: H, x1: 0, y1: 0 };
    const st = [s];
    label[s] = id;
    while (st.length) {
      const i = st.pop();
      const x = i % W;
      const y = (i / W) | 0;
      p.n++;
      p.x0 = Math.min(p.x0, x); p.x1 = Math.max(p.x1, x);
      p.y0 = Math.min(p.y0, y); p.y1 = Math.max(p.y1, y);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const j = ny * W + nx;
          if (!bg[j] && label[j] < 0) {
            label[j] = id;
            st.push(j);
          }
        }
    }
    parts.push(p);
  }
  const big = parts.map((p, id) => ({ ...p, id })).sort((a, b) => b.n - a.n).slice(0, 3).sort((a, b) => a.x0 - b.x0);
  const owner = new Int32Array(parts.length).fill(-1);
  for (const [k, b] of big.entries()) owner[b.id] = k;
  for (const [id, p] of parts.entries()) {
    if (owner[id] >= 0 || p.n < 30) continue; // dust is dropped
    const cx = (p.x0 + p.x1) / 2, cy = (p.y0 + p.y1) / 2;
    const d = (b) => Math.max(0, b.x0 - cx, cx - b.x1) + Math.max(0, b.y0 - cy, cy - b.y1);
    const k = big.reduce((m, b, i) => (d(b) < d(big[m]) ? i : m), 0);
    if (d(big[k]) < 40) owner[id] = k;
  }

  for (const [k, name] of names.entries()) {
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (let i = 0; i < W * H; i++)
      if (label[i] >= 0 && owner[label[i]] === k) {
        const x = i % W, y = (i / W) | 0;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
    const pad = 4;
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    const fig = Buffer.alloc(w * h * 4);
    const mask = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y + y0) * W + (x + x0);
        const o = (y * w + x) * 4;
        const mine = label[i] >= 0 && owner[label[i]] === k;
        if (!mine) continue;
        let [r, g, b] = px(i);
        const a = alpha(i);
        // magenta: how much (0..1), and its shading
        const m = Math.max(0, Math.min(1, (Math.min(r, b) - g - 50) / 110));
        if (m > 0) {
          const shade = Math.min(1, Math.max(r, b) / 245);
          const grey = Math.round(232 * shade);
          r = Math.round(r + (grey - r) * m);
          g = Math.round(g + (grey - g) * m);
          b = Math.round(b + (grey - b) * m);
          mask[o] = mask[o + 1] = mask[o + 2] = 255;
          mask[o + 3] = Math.round(255 * m * (a / 255));
        }
        fig[o] = r; fig[o + 1] = g; fig[o + 2] = b; fig[o + 3] = a;
      }
    const scale = h > MAX_H ? MAX_H / h : 1;
    const size = { width: Math.round(w * scale), height: Math.round(h * scale) };
    const raw = { raw: { width: w, height: h, channels: 4 } };
    await sharp(fig, raw).resize(size).webp({ quality: 86, alphaQuality: 90, effort: 5 }).toFile(path.join(out, `${name}.webp`));
    await sharp(mask, raw).resize(size).webp({ quality: 80, alphaQuality: 85, effort: 5 }).toFile(path.join(out, `${name}-mask.webp`));
    console.log(name, size.width, "×", size.height);
  }
}

await sheet(low, ["1-serf", "2-levy", "3-man-at-arms"]);
await sheet(high, ["4-knight", "5-lord", "6-king"]);
