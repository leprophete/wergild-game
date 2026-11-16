import { FACTION_BY_ID } from "@/lib/factions";
import { GRID_W } from "@config/game";
import { STATIC_CELLS } from "./layout";
import { CELL, WORLD_W, pennant, type ZoneShape } from "./render";
import { onTick, type Ticket } from "@/lib/ticker";

/**
 * The living map: a light canvas laid over the cached map (under the illuminated frame), never
 * catching the pointer. Smoke over the burning mill of the Burnt Fields, mist drifting over the
 * Cradle Fen (and lightly over the sea), the river flowing south, glints on the sea, embers in
 * the fire, campfires on the strongest cells, rippling pennants, a crow every five minutes,
 * candles in the windows at night (UTC), and the golden sheen of the hourly score.
 *
 * Performance rules:
 *  - 15 frames a second for the slow drift, 30 at most while the crow flies or the sheen sweeps,
 *    on the page's shared slow clock (lib/ticker: the banners sway in the same frames);
 *  - stopped while the tab is hidden, while the map is off screen, and with
 *    prefers-reduced-motion (then the pennants go back to the cached map, still);
 *  - everything is a function of the clock (no particle state to simulate or catch up);
 *  - soft shapes are small pre-rendered sprites, drawn only where the view is.
 * The main canvas keeps its on-demand rendering: this layer never asks it to redraw.
 */

export interface AmbientHost {
  view(): { s: number; tx: number; ty: number };
  size(): { w: number; h: number; dpr: number };
  zones(): ZoneShape[];
  /** true when the pennants are drawn here (and left out of the main canvas) */
  pennants(): boolean;
  /** the night veil's strength (0 by day, 0.35 at most): the candles light up with it */
  night(): number;
  /** campfires: world positions (a few of the cells holding the most soldiers) */
  fires(): { x: number; y: number }[];
}

/** Slow things (smoke, mist, glints, pennants) at 15 frames a second; the crow and the score sheen at 30. */
const SLOW_FPS = 15;
const FAST_FPS = 30;
const C = CELL;

/** a stable pseudo-random number in [0, 1) for two integers */
function hash(a: number, b: number) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function sprite(
  w: number,
  h: number,
  paint: (g: CanvasRenderingContext2D) => void,
) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d")!);
  return c;
}
function softBlob(size: number, rgb: string, core = 0.15) {
  return sprite(size, size, (g) => {
    const r = size / 2;
    const grad = g.createRadialGradient(r, r, 0, r, r, r);
    grad.addColorStop(0, `rgba(${rgb},1)`);
    grad.addColorStop(core, `rgba(${rgb},0.85)`);
    grad.addColorStop(0.6, `rgba(${rgb},0.3)`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  });
}

// --- where things live (world units; 1 cell = 32) ---------------------------------------------
/** The burning windmill (Wretches' base camp): the cap and the two fires beside it. */
const SMOKE = [
  {
    x: 37.2 * C,
    y: 17.2 * C,
    period: 0.3,
    life: 6.5,
    rise: 13,
    s0: 8,
    s1: 66,
    a: 0.34,
  },
  {
    x: 38.7 * C,
    y: 18.6 * C,
    period: 0.42,
    life: 5,
    rise: 11,
    s0: 6,
    s1: 48,
    a: 0.27,
  },
  {
    x: 35.6 * C,
    y: 19.1 * C,
    period: 0.5,
    life: 4.5,
    rise: 10,
    s0: 6,
    s1: 42,
    a: 0.22,
  },
];
/** The Cradle Fen: three sheets of mist drift east, about a minute per crossing. */
const FEN = {
  x0: 2.5 * C,
  x1: 16 * C,
  sheets: [17.9, 19.6, 21.3].map((y) => y * C),
  pass: 60,
};
/** And a lighter one over the open sea at the top of the map (slower). */
const SEA_MIST = { x0: -6 * C, x1: 54 * C, y: 0.9 * C, pass: 140 };
/** The river and the moat round Knave's Hollow (not the open sea): the water flows south. */
const isRiver = (x: number, y: number) =>
  x >= 14 && x <= 33 && y >= 3 && y <= 26;
const FLOW_BOX = { x0: 14 * C, y0: 3 * C, x1: 34 * C, y1: 27 * C };
/** the flow layer's resolution (px per world unit): soft by nature */
const FLOW_RES = 0.5;
/** Open-sea cells: glints twinkle on them. */
const SEA: { x: number; y: number }[] = STATIC_CELLS.filter(
  (c) => c.terrain === "water" && !isRiver(c.x, c.y),
).map((c) => ({
  x: c.x * C,
  y: c.y * C,
}));
const GLINTS = 22;
/** Embers blinking in the fire round the mill (cell coordinates). */
const EMBERS: [number, number][] = [
  [35.4, 19.0],
  [36.0, 18.6],
  [36.6, 19.2],
  [37.4, 18.9],
  [38.2, 19.3],
  [38.9, 18.7],
  [39.4, 19.1],
  [36.9, 18.2],
  [37.8, 17.9],
  [35.9, 19.5],
].map(([x, y]) => [x * C, y * C]);

/** Candle light in the windows of the villages and castles, at night (cell coordinates). */
const CANDLES: [number, number][] = [
  // the stilt houses of the Cradle Fen
  [6.7, 18.7],
  [8.3, 18.9],
  [10.1, 18.5],
  [11.9, 17.5],
  [13.4, 17.6],
  [13.9, 20.7],
  [14.4, 20.9],
  // Knave's Hollow, the walled town on the island
  [21.4, 13.6],
  [22.7, 14.4],
  [23.6, 13.1],
  [24.6, 11.9],
  [25.3, 13.7],
  [26.3, 14.6],
  [27.2, 13.4],
  // the chapel of the Weeping Barrows
  [37.1, 5.9],
  [38.3, 5.6],
  // lanterns at the mouths of the Gnawing Pits
  [13.5, 7.3],
  [17.1, 7.6],
  [11.9, 10.1],
].map(([x, y]) => [x * C, y * C]);

/** The crow: once 8 s after arrival, then every 5 minutes. */
const CROW_FIRST_S = 8;
const CROW_EVERY_S = 300;
const CROW_FLIGHT_S = 11;

export class Ambient {
  private canvas: HTMLCanvasElement;
  private host: AmbientHost;
  private living = false;
  private visible = true;
  private onscreen = true;
  private ticket: Ticket | null = null;
  private cleared = true;
  private sprites: {
    smoke: HTMLCanvasElement;
    mist: HTMLCanvasElement;
    glint: HTMLCanvasElement;
    candle: HTMLCanvasElement;
  } | null = null;
  /** the river's flow: a mask cut from the illustration's own water, and two ripple patterns */
  private flow: {
    mask: HTMLCanvasElement;
    out: HTMLCanvasElement;
    a: CanvasPattern;
    b: CanvasPattern;
  } | null = null;
  private flowLoading = false;
  private flowStep = -1;
  private crowFrames: HTMLImageElement[] = [];
  private crow: { start: number; dir: 1 | -1; y0: number; y1: number } | null =
    null;
  private nextCrow = 0;
  private crowArmed = false;
  private sheen: { path: Path2D; start: number } | null = null;
  /** frames drawn (dev stats) */
  frames = 0;

  constructor(canvas: HTMLCanvasElement, host: AmbientHost) {
    this.canvas = canvas;
    this.host = host;
  }

  /** Living effects on (wide screens, motion allowed) or off. */
  setLiving(on: boolean) {
    if (this.living === on) return;
    this.living = on;
    if (on) {
      if (!this.crowArmed) {
        this.crowArmed = true;
        this.nextCrow = performance.now() + CROW_FIRST_S * 1000;
      }
      this.loadCrow();
      this.loadFlow();
    }
    this.kick();
  }
  setVisible(v: boolean) {
    this.visible = v;
    this.kick();
  }
  setOnscreen(v: boolean) {
    this.onscreen = v;
    this.kick();
  }
  get isLiving() {
    return this.living;
  }

  /** The golden sheen over the cells that just scored (1.5 s). */
  sheenOver(cells: number[]) {
    if (!cells.length) return;
    const path = new Path2D();
    for (const id of cells)
      path.rect((id % GRID_W) * C, Math.floor(id / GRID_W) * C, C, C);
    this.sheen = { path, start: performance.now() };
    this.kick();
  }

  /** Dev: send a crow now. */
  crowNow() {
    this.loadCrow();
    this.nextCrow = performance.now();
    this.kick();
  }

  destroy() {
    this.ticket?.stop();
    this.ticket = null;
  }

  private wants() {
    if (!this.visible) return false;
    return (this.living && this.onscreen) || this.sheen !== null;
  }
  private kick() {
    if (this.wants()) {
      if (!this.ticket) this.ticket = onTick(SLOW_FPS, this.tick);
    } else if (this.ticket) {
      this.ticket.stop();
      this.ticket = null;
    }
  }
  private tick = (t: number) => {
    this.draw(t);
    this.ticket?.setFps(this.crow || this.sheen ? FAST_FPS : SLOW_FPS);
    if (!this.wants()) this.kick();
  };

  /**
   * The river's mask, once: the illustration (1×) inside the river's cells, kept where its colour
   * is water (grey-blue, little saturation) and not the tan of the banks; then two tileable
   * ripple patterns (light crests) that scroll south at two speeds.
   */
  private loadFlow() {
    if (this.flow || this.flowLoading) return;
    this.flowLoading = true;
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      const W = Math.round((FLOW_BOX.x1 - FLOW_BOX.x0) * FLOW_RES);
      const H = Math.round((FLOW_BOX.y1 - FLOW_BOX.y0) * FLOW_RES);
      const k = img.naturalWidth / WORLD_W; // image px per world unit
      const mask = sprite(W, H, (g) =>
        g.drawImage(
          img,
          FLOW_BOX.x0 * k,
          FLOW_BOX.y0 * k,
          (FLOW_BOX.x1 - FLOW_BOX.x0) * k,
          (FLOW_BOX.y1 - FLOW_BOX.y0) * k,
          0,
          0,
          W,
          H,
        ),
      );
      const g = mask.getContext("2d")!;
      const d = g.getImageData(0, 0, W, H);
      for (let j = 0; j < H; j++)
        for (let i = 0; i < W; i++) {
          const o = (j * W + i) * 4;
          const cx = Math.floor((FLOW_BOX.x0 + i / FLOW_RES) / C);
          const cy = Math.floor((FLOW_BOX.y0 + j / FLOW_RES) / C);
          const cell = STATIC_CELLS[cy * GRID_W + cx];
          const water = cell && cell.terrain === "water" && isRiver(cx, cy);
          const sat = d.data[o] - d.data[o + 2]; // tan land: ~80, water: < 40
          d.data[o] = d.data[o + 1] = d.data[o + 2] = 255;
          d.data[o + 3] = water
            ? Math.round(255 * clamp01((52 - sat) / 22))
            : 0;
        }
      g.putImageData(d, 0, 0);
      const tile = (seed: number, n: number) =>
        sprite(48, 48, (t) => {
          t.strokeStyle = "rgba(255,252,240,0.9)";
          t.lineCap = "round";
          for (let i = 0; i < n; i++) {
            const x = hash(seed, i) * 48;
            const y = hash(i, seed) * 48;
            const w = 5 + hash(seed + 3, i) * 8;
            t.lineWidth = 1 + hash(i, seed + 5) * 0.7;
            for (const dx of [-48, 0, 48])
              for (const dy of [-48, 0, 48]) {
                t.beginPath();
                t.moveTo(x + dx - w, y + dy);
                t.quadraticCurveTo(x + dx, y + dy + 2.2, x + dx + w, y + dy);
                t.stroke();
              }
          }
        });
      const out = sprite(W, H, () => {});
      const og = out.getContext("2d")!;
      this.flow = {
        mask,
        out,
        a: og.createPattern(tile(5, 9), "repeat")!,
        b: og.createPattern(tile(11, 6), "repeat")!,
      };
    };
    img.src = "/map/world@1x.webp";
  }

  private loadCrow() {
    if (this.crowFrames.length) return;
    this.crowFrames = [
      "/ornaments/web/crow_wings_up.webp",
      "/ornaments/web/crow_wings_down.webp",
    ].map((src) => {
      const im = new Image();
      im.decoding = "async";
      im.src = src;
      return im;
    });
  }

  /**
   * Draws one frame for the current view. Also called by the map right after it recomposes
   * (pan, zoom, new data), so the pennants follow the map in the same frame.
   */
  draw(now = performance.now()) {
    const { w, h, dpr } = this.host.size();
    const cv = this.canvas;
    const W = Math.round(w * dpr);
    const H = Math.round(h * dpr);
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
    }
    const ctx = cv.getContext("2d");
    if (!ctx || !W || !H) return;
    const flags = this.host.pennants();
    if (!this.living && !this.sheen && !flags) {
      if (!this.cleared) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, W, H);
        this.cleared = true;
      }
      return;
    }
    this.cleared = false;
    this.frames++;
    if (!this.sprites)
      this.sprites = {
        smoke: softBlob(64, "52,44,40", 0.2),
        mist: softBlob(96, "238,232,216", 0.25),
        glint: sprite(24, 24, (g) => {
          const grad = g.createRadialGradient(12, 12, 0, 12, 12, 12);
          grad.addColorStop(0, "rgba(255,252,236,1)");
          grad.addColorStop(0.25, "rgba(255,248,220,0.55)");
          grad.addColorStop(1, "rgba(255,248,220,0)");
          g.fillStyle = grad;
          g.fillRect(0, 0, 24, 24);
          g.fillStyle = "rgba(255,253,240,0.9)";
          g.fillRect(2, 11.4, 20, 1.2);
          g.fillRect(11.4, 5, 1.2, 14);
        }),
        candle: sprite(32, 32, (g) => {
          const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
          grad.addColorStop(0, "rgba(255,236,170,1)");
          grad.addColorStop(0.12, "rgba(255,206,110,0.9)");
          grad.addColorStop(0.4, "rgba(240,150,50,0.32)");
          grad.addColorStop(1, "rgba(220,120,40,0)");
          g.fillStyle = grad;
          g.fillRect(0, 0, 32, 32);
        }),
      };
    const v = this.host.view();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.setTransform(dpr * v.s, 0, 0, dpr * v.s, dpr * v.tx, dpr * v.ty);
    const view = {
      x0: -v.tx / v.s,
      y0: -v.ty / v.s,
      x1: (w - v.tx) / v.s,
      y1: (h - v.ty) / v.s,
    };
    const seen = (x: number, y: number, r: number) =>
      x + r > view.x0 && x - r < view.x1 && y + r > view.y0 && y - r < view.y1;
    const t = now / 1000;
    const sp = this.sprites;

    if (this.living) {
      // the river flows south: ripples scroll down, cut to the water's own shape
      const fl = this.flow;
      if (
        fl &&
        seen(
          (FLOW_BOX.x0 + FLOW_BOX.x1) / 2,
          (FLOW_BOX.y0 + FLOW_BOX.y1) / 2,
          (FLOW_BOX.y1 - FLOW_BOX.y0) / 2,
        )
      ) {
        // the ripples are slow: their layer is recomposed 7.5 times a second, and reused between
        const step = Math.floor(t * 7.5);
        const o = fl.out.getContext("2d")!;
        const W = fl.out.width;
        const H = fl.out.height;
        if (step !== this.flowStep) {
          this.flowStep = step;
          o.globalCompositeOperation = "source-over";
          o.clearRect(0, 0, W, H);
          for (const [pat, speed, dx, alpha] of [
            [fl.a, 5.5, 0, 0.75],
            [fl.b, 8.5, 17, 0.5],
          ] as const) {
            const off = (t * speed) % 48;
            o.save();
            o.globalAlpha = alpha;
            o.translate(dx, off);
            o.fillStyle = pat;
            o.fillRect(-dx, -off, W, H);
            o.restore();
          }
          o.globalCompositeOperation = "destination-in";
          o.drawImage(fl.mask, 0, 0);
        }
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.3;
        ctx.drawImage(
          fl.out,
          FLOW_BOX.x0,
          FLOW_BOX.y0,
          FLOW_BOX.x1 - FLOW_BOX.x0,
          FLOW_BOX.y1 - FLOW_BOX.y0,
        );
      }

      // glints twinkle on the open sea
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < GLINTS && SEA.length; i++) {
        const period = 2.6 + hash(i, 7) * 1.8;
        const k = (t + hash(i, 3) * period) / period;
        const cycle = Math.floor(k);
        const ph = k - cycle;
        if (ph > 0.38) continue;
        const a = Math.sin((Math.PI * ph) / 0.38);
        const cell = SEA[Math.floor(hash(i, cycle) * SEA.length)];
        const x = cell.x + 4 + hash(cycle, i) * (C - 8);
        const y = cell.y + 4 + hash(cycle + 11, i) * (C - 8);
        if (!seen(x, y, 10)) continue;
        const s = 8 + 5 * a;
        ctx.globalAlpha = 0.42 * a;
        ctx.drawImage(sp.glint, x - s / 2, y - s / 2, s, s);
      }
      ctx.globalCompositeOperation = "source-over";

      // mist: three sheets over the Cradle Fen (about a minute per crossing), one lighter over the sea
      const sheet = (
        x0: number,
        x1: number,
        y: number,
        pass: number,
        phase: number,
        w: number,
        h: number,
        alpha: number,
      ) => {
        const p = (((t / pass + phase) % 1) + 1) % 1;
        const x = x0 + p * (x1 - x0);
        const yy = y + Math.sin(t * 0.11 + phase * 9) * 5;
        if (!seen(x, yy, w)) return;
        ctx.globalAlpha = alpha * clamp01(Math.min(p, 1 - p) / 0.2);
        ctx.drawImage(sp.mist, x - w / 2, yy - h / 2, w, h);
      };
      FEN.sheets.forEach((y, i) =>
        sheet(
          FEN.x0,
          FEN.x1,
          y,
          FEN.pass,
          i / 3 + hash(i, 4) * 0.1,
          7.5 * C,
          2.6 * C,
          0.24,
        ),
      );
      sheet(
        SEA_MIST.x0,
        SEA_MIST.x1,
        SEA_MIST.y,
        SEA_MIST.pass,
        0.35,
        16 * C,
        1.9 * C,
        0.13,
      );

      // smoke over the burning mill
      for (let e = 0; e < SMOKE.length; e++) {
        const m = SMOKE[e];
        if (!seen(m.x, m.y - m.rise * m.life, m.s1 + m.rise * m.life)) continue;
        const kNow = Math.floor(t / m.period);
        for (let k = kNow - Math.ceil(m.life / m.period); k <= kNow; k++) {
          const age = t - k * m.period;
          if (age < 0 || age > m.life) continue;
          const r = hash(e * 9973 + 1, k);
          const u = age / m.life;
          const wind = 6 + r * 5;
          const x =
            m.x + (r - 0.5) * 10 + wind * age + Math.sin(age * 0.9 + r * 6) * 5;
          const y = m.y - m.rise * age * (0.85 + r * 0.3);
          const s = m.s0 + (m.s1 - m.s0) * Math.sqrt(u);
          ctx.globalAlpha = m.a * clamp01(u / 0.1) * Math.pow(1 - u, 1.3);
          ctx.drawImage(sp.smoke, x - s / 2, y - s / 2, s, s);
        }
      }
      // embers blinking in the fire
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < EMBERS.length; i++) {
        const [ex, ey] = EMBERS[i];
        if (!seen(ex, ey, 12)) continue;
        const f = Math.max(
          0,
          Math.sin(t * (2.3 + hash(i, 61) * 2.5) + hash(i, 67) * 6.3),
        );
        const rise = ((t * 0.45 + hash(i, 71)) % 1) * 7;
        ctx.globalAlpha = 0.85 * f * f;
        const s = 7 + 3 * f;
        ctx.drawImage(sp.candle, ex - s / 2, ey - rise - s / 2, s, s);
      }
      ctx.globalCompositeOperation = "source-over";

      // campfires on a few of the strongest cells: brighter at night
      const night = this.host.night() / 0.35;
      for (const [i, fire] of this.host.fires().entries()) {
        const { x, y } = fire;
        if (!seen(x, y, 30)) continue;
        // a thin trail of smoke
        for (let k = 0; k < 4; k++) {
          const age = (t * 0.42 + k / 4 + hash(i, 81)) % 1;
          const sz = 4 + age * 11;
          ctx.globalAlpha = 0.16 * clamp01(age / 0.15) * (1 - age);
          ctx.drawImage(
            sp.smoke,
            x + age * 7 + Math.sin(age * 5 + i) * 2 - sz / 2,
            y - 6 - age * 26 - sz / 2,
            sz,
            sz,
          );
        }
        // the glow, then the flame (two tongues), flickering
        const f =
          0.8 +
          0.12 * Math.sin(t * 9.1 + i * 2.1) +
          0.08 * Math.sin(t * 15.7 + i);
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = (0.3 + 0.6 * night) * f;
        const g = 22 + 14 * night;
        ctx.drawImage(sp.candle, x - g / 2, y - 3 - g / 2, g, g);
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 0.75 + 0.25 * night;
        ctx.strokeStyle = "rgba(42,31,20,0.9)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(x - 3.5, y + 1);
        ctx.lineTo(x + 3.5, y - 0.5);
        ctx.moveTo(x - 3.5, y - 0.5);
        ctx.lineTo(x + 3.5, y + 1);
        ctx.stroke();
        const tongue = (w: number, h: number, sway: number, col: string) => {
          ctx.beginPath();
          ctx.moveTo(x - w, y);
          ctx.quadraticCurveTo(x - w, y - h * 0.55, x + sway, y - h);
          ctx.quadraticCurveTo(x + w, y - h * 0.55, x + w, y);
          ctx.closePath();
          ctx.fillStyle = col;
          ctx.fill();
        };
        const sw = Math.sin(t * 6.3 + i) * 1.2;
        tongue(3.8, 10.5 * f, sw, "rgba(226,104,36,0.95)");
        tongue(2, 6.4 * f, sw * 0.6, "rgba(255,214,120,0.95)");
      }
      ctx.globalAlpha = 1;

      // night: candles flicker in the windows (their light grows with the veil)
      const n = night;
      if (n > 0.02) {
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < CANDLES.length; i++) {
          const [x, y] = CANDLES[i];
          if (!seen(x, y, 20)) continue;
          const ph = hash(i, 41) * 6.28;
          const f =
            0.68 +
            0.18 * Math.sin(t * 7.3 + ph) +
            0.14 * Math.sin(t * 12.7 + ph * 2.3);
          const s = 21 + 5 * f;
          ctx.globalAlpha = Math.min(1, n * f);
          ctx.drawImage(sp.candle, x - s / 2, y - s / 2, s, s);
        }
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
      }
    }

    // pennants, rippling
    if (flags) {
      const px = 1 / v.s;
      for (const z of this.host.zones()) {
        const mk = z.marker;
        if (mk.kind !== "pennant" || !seen(mk.x, mk.y, 24 * px)) continue;
        const phase = this.living
          ? t * 3.1 + hash(mk.x, mk.y) * 6.28
          : undefined;
        pennant(ctx, mk.x, mk.y, FACTION_BY_ID[z.owner].color, px, phase);
      }
    }

    // the crow
    if (this.living) {
      if (
        !this.crow &&
        now >= this.nextCrow &&
        this.crowFrames.every((f) => f.complete && f.naturalWidth)
      ) {
        const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
        const y0 = (3 + Math.random() * 14) * C;
        this.crow = {
          start: now,
          dir,
          y0,
          y1: y0 + (Math.random() - 0.4) * 6 * C,
        };
      }
      const c = this.crow;
      if (c) {
        const u = (now - c.start) / (CROW_FLIGHT_S * 1000);
        if (u >= 1) {
          this.crow = null;
          this.nextCrow = c.start + CROW_EVERY_S * 1000;
        } else {
          const from = -4 * C;
          const to = WORLD_W + 4 * C;
          const x = c.dir > 0 ? from + (to - from) * u : to - (to - from) * u;
          const y = c.y0 + (c.y1 - c.y0) * u + Math.sin(u * Math.PI * 3) * 10;
          // flaps, then glides a while (wings down), then flaps again
          const gliding = Math.sin(u * 9) > 0.55;
          const im = this.crowFrames[gliding ? 1 : Math.floor(t * 5.5) % 2];
          const cw = 2.6 * C;
          const ch = (cw * im.naturalHeight) / im.naturalWidth;
          if (seen(x, y, cw)) {
            ctx.save();
            ctx.translate(x, y);
            // the drawings face left: mirrored when flying east
            if (c.dir > 0) ctx.scale(-1, 1);
            ctx.globalAlpha = clamp01(Math.min(u, 1 - u) / 0.04) * 0.92;
            ctx.drawImage(im, -cw / 2, -ch / 2, cw, ch);
            ctx.restore();
          }
        }
      }
    }

    // the hourly score: a golden sheen sweeps the cells that scored
    if (this.sheen) {
      const p = (now - this.sheen.start) / 1500;
      if (p >= 1) this.sheen = null;
      else {
        const bx = -0.25 * WORLD_W + 1.5 * WORLD_W * p;
        const g = ctx.createLinearGradient(bx - 150, -140, bx + 150, 140);
        g.addColorStop(0, "rgba(232,196,104,0)");
        g.addColorStop(0.5, "rgba(255,222,140,0.48)");
        g.addColorStop(1, "rgba(232,196,104,0)");
        ctx.save();
        ctx.clip(this.sheen.path);
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.1 * Math.sin(Math.PI * p);
        ctx.fillStyle = "#C9A24B";
        ctx.fill(this.sheen.path);
        ctx.globalAlpha = 1;
        ctx.fillStyle = g;
        ctx.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }
}
