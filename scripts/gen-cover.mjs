// Generates the home page grimoire's leather: public/ornaments/web/cover_front.webp (the front board,
// blind-tooled: nested frames of stamped roundels and foliage pressed into worn calf) and
// cover_spine.webp (the spine, raised bands). Everything procedural: mottled reddish calf, pebble
// grain, stains, scuffs, rubbed edges; the tooling is drawn as a height map and lit from the top left.
// Usage: node scripts/gen-cover.mjs
import sharp from "sharp";

let seed = 11;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;

function lattice(p, n) {
  const g = Float32Array.from({ length: p * p }, rnd);
  const s = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const fx = (x / n) * p, fy = (y / n) * p;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = s(fx - x0), ty = s(fy - y0);
    const at = (i, j) => g[(((j % p) + p) % p) * p + (((i % p) + p) % p)];
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
    return a + (b - a) * ty;
  };
}

/** worn calf, `w` × `h`, with an optional height map (0..1, tooling pressed in) */
async function leather(w, h, height, { rub = 1 } = {}) {
  const N = Math.max(w, h);
  const oct = [lattice(3, N), lattice(6, N), lattice(12, N), lattice(28, N), lattice(70, N)];
  const wt = [0.34, 0.26, 0.18, 0.13, 0.09];
  const stain = lattice(9, N);
  const grain = lattice(260, N);
  const scuff = lattice(40, N);
  const wear = lattice(14, N); // the tooling, worn unevenly: crisp here, nearly rubbed out there
  const out = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let m = 0;
      for (let k = 0; k < oct.length; k++) m += oct[k](x, y) * wt[k];
      // light 0..1
      let l = 0.5 + (m - 0.5) * 1.25 + (grain(x, y) - 0.5) * 0.12 + (rnd() - 0.5) * 0.05;
      // dark stains (old handling, damp)
      const st = stain(x, y);
      if (st > 0.62) l -= (st - 0.62) * 1.1;
      // scuffs: rubbed lighter patches
      const sc = scuff(x, y);
      if (sc > 0.72) l += (sc - 0.72) * 0.9;
      // edges and corners: darkened by hands, the very rim rubbed lighter
      const ex = Math.min(x, w - 1 - x) / w, ey = Math.min(y, h - 1 - y) / h;
      const e = Math.min(ex * 1.4, ey);
      l -= Math.max(0, 0.08 - e) * 3.2 * rub;
      if (e < 0.012) l += (0.012 - e) * 14 * rub;
      // the tooling: pressed in (darker, burnished), lit from the top left
      if (height) {
        const i = y * w + x;
        const hv = height[i];
        const dx = height[Math.min(w * h - 1, i + 1)] - height[Math.max(0, i - 1)];
        const dy = height[Math.min(w * h - 1, i + w)] - height[Math.max(0, i - w)];
        const k = Math.min(1, 0.35 + wear(x, y) * 0.95);
        l -= hv * 0.42 * k;
        l += (dx + dy) * 1.6 * k; // a groove: its upper-left wall in shade, its lower-right wall catches the light
      }
      l = Math.max(0, Math.min(1, l));
      // reddish-brown calf: #2a1209 (shadow) .. #9a5a32 (rubbed)
      const o = (y * w + x) * 3;
      out[o] = 42 + l * 112;
      out[o + 1] = 18 + l * 72;
      out[o + 2] = 9 + l * 41;
    }
  return out;
}

/** blurs a height map (box blur, a few passes): the stamps' soft shoulders */
function blur(src, w, h, r, passes = 2) {
  let a = src;
  for (let p = 0; p < passes; p++) {
    const b = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      let s = 0;
      for (let x = -r; x <= r; x++) s += a[y * w + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        b[y * w + x] = s / (2 * r + 1);
        s += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)];
      }
    }
    const c = new Float32Array(w * h);
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += b[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        c[y * w + x] = s / (2 * r + 1);
        s += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x];
      }
    }
    a = c;
  }
  return a;
}

async function heightFromSvg(svg, w, h) {
  const { data } = await sharp(Buffer.from(svg)).resize(w, h).greyscale().raw().toBuffer({ resolveWithObject: true });
  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = data[i * (data.length / (w * h))] / 255;
  return out;
}

// ── the front board ───────────────────────────────────────────────────────────────────────────
const W = 860, H = 1200;

/** a run of stamps along a rectangle's band (`inset` from the edge, band `bw` wide) */
function band(inset, bw, stamp, step) {
  let s = "";
  const x0 = inset, y0 = inset, x1 = W - inset, y1 = H - inset;
  const c = bw / 2;
  for (let x = x0 + c; x <= x1 - c + 0.1; x += step) s += stamp(x, y0 + c, 0) + stamp(x, y1 - c, 0);
  for (let y = y0 + c + step; y <= y1 - c - step + 0.1; y += step) s += stamp(x0 + c, y, 90) + stamp(x1 - c, y, 90);
  return s;
}
const fillet = (inset, sw = 3) => `<rect x="${inset}" y="${inset}" width="${W - 2 * inset}" height="${H - 2 * inset}" fill="none" stroke="#fff" stroke-width="${sw}"/>`;
// a roundel: a ring, a smaller ring, a boss
const roundel = (r) => (x, y) =>
  `<g transform="translate(${x} ${y})"><circle r="${r}" fill="none" stroke="#fff" stroke-width="3"/><circle r="${r * 0.62}" fill="none" stroke="#fff" stroke-width="2.4"/><circle r="${r * 0.22}" fill="#fff"/>` +
  [0, 60, 120, 180, 240, 300].map((a) => `<circle cx="${Math.cos((a * Math.PI) / 180) * r * 0.42}" cy="${Math.sin((a * Math.PI) / 180) * r * 0.42}" r="${r * 0.07}" fill="#fff"/>`).join("") +
  `</g>`;
// a foliate stamp: a vase of leaves, rotated along the band
const leafy = (s) => (x, y, rot) =>
  `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s / 20})" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round">` +
  `<path d="M0 -18 C 7 -10, 7 -2, 0 4 C -7 -2, -7 -10, 0 -18 Z"/><path d="M0 4 L0 16"/><path d="M0 9 C 6 7, 10 10, 12 15 M0 9 C -6 7, -10 10, -12 15"/><path d="M-9 -4 C -14 -8, -14 -14, -10 -17 M9 -4 C 14 -8, 14 -14, 10 -17"/><circle cx="0" cy="-8" r="2" fill="#fff"/></g>`;
// a small lozenge with a dot, between the leaves
const lozenge = (s) => (x, y, rot) => `<g transform="translate(${x} ${y}) rotate(${rot})"><path d="M0 ${-s} L${s * 0.7} 0 L0 ${s} L${-s * 0.7} 0 Z" fill="none" stroke="#fff" stroke-width="2"/><circle r="${s * 0.22}" fill="#fff"/></g>`;

const tooling = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#000"/>
${fillet(34)}${fillet(41, 2)}
${band(44, 70, roundel(27), 74)}
${fillet(116)}${fillet(123, 2)}
${band(128, 52, leafy(40), 46)}
${fillet(182)}${fillet(189, 2)}
${band(194, 34, lozenge(10), 30)}
${fillet(230, 3)}
<path d="M230 230 L280 280 M${W - 230} 230 L${W - 280} 280 M230 ${H - 230} L280 ${H - 280} M${W - 230} ${H - 230} L${W - 280} ${H - 280}" stroke="#fff" stroke-width="3"/>
${fillet(280, 2)}
</svg>`;

const hFront = blur(await heightFromSvg(tooling, W, H), W, H, 1, 2);
const front = await leather(W, H, hFront);
const f = await sharp(front, { raw: { width: W, height: H, channels: 3 } })
  .webp({ quality: 80, smartSubsample: true })
  .toFile("public/ornaments/web/cover_front.webp");
console.log("cover_front.webp", f.width, "×", f.height, Math.round(f.size / 1024), "KB");

// ── the spine: raised bands (nerfs) between panels, each panel framed by a fillet ───────────────
const SW = 150, SH = H;
const bands = [0.17, 0.35, 0.53, 0.71, 0.86];
const spineSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SW}" height="${SH}"><rect width="${SW}" height="${SH}" fill="#000"/>
${bands.map((b) => `<rect x="0" y="${b * SH - 9}" width="${SW}" height="18" fill="#fff"/>`).join("")}
${[0.05, ...bands]
  .map((b, i, a) => {
    const y0 = b * SH + 22, y1 = (a[i + 1] ?? 0.97) * SH - 22;
    return `<rect x="22" y="${y0}" width="${SW - 44}" height="${y1 - y0}" fill="none" stroke="#fff" stroke-width="2.4"/><path d="M22 ${y0} L${SW - 22} ${y1} M${SW - 22} ${y0} L22 ${y1}" stroke="#fff" stroke-width="2"/>`;
  })
  .join("")}
</svg>`;
// bands stand out (raised), tooling is pressed in: build the band relief separately
const hSpineTool = blur(await heightFromSvg(spineSvg.replace(/<rect x="0" y="[^"]+" width="150" height="18" fill="#fff"\/>/g, ""), SW, SH), SW, SH, 1, 2);
const hBands = blur(await heightFromSvg(spineSvg.replace(/<rect x="22"[^>]*\/>|<path[^>]*\/>/g, ""), SW, SH), SW, SH, 4, 3);
const hSpine = new Float32Array(SW * SH);
for (let i = 0; i < hSpine.length; i++) hSpine[i] = hSpineTool[i] - hBands[i] * 0.9; // negative: raised
const spine = await leather(SW, SH, hSpine, { rub: 1.6 });
// the spine is rounded: shade it across its width
for (let y = 0; y < SH; y++)
  for (let x = 0; x < SW; x++) {
    const t = x / (SW - 1);
    const k = 0.62 + 0.46 * Math.sin(t * Math.PI) - (1 - t) * 0.12;
    const o = (y * SW + x) * 3;
    for (let c = 0; c < 3; c++) spine[o + c] = Math.min(255, spine[o + c] * k);
  }
const s = await sharp(spine, { raw: { width: SW, height: SH, channels: 3 } })
  .webp({ quality: 80 })
  .toFile("public/ornaments/web/cover_spine.webp");
console.log("cover_spine.webp", s.width, "×", s.height, Math.round(s.size / 1024), "KB");
