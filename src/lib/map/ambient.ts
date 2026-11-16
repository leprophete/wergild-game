import { FACTION_BY_ID } from "@/lib/factions";
import { GRID_W } from "@config/game";
import { STATIC_CELLS } from "./layout";
import { CELL, WORLD_W, pennant, type ZoneShape } from "./render";
import { onTick, type Ticket } from "@/lib/ticker";

/**
 * The living map: a light canvas laid over the cached map (under the illuminated frame), never
 * catching the pointer. Smoke over the burning mill of the Burnt Fields, mist drifting over the
 * Cradle Fen, glints on the river, rippling pennants, a crow now and then, and the golden sheen
 * of the hourly score.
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

function sprite(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void) {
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
  { x: 37.2 * C, y: 17.2 * C, period: 0.3, life: 6.5, rise: 13, s0: 8, s1: 66, a: 0.34 },
  { x: 38.7 * C, y: 18.6 * C, period: 0.42, life: 5, rise: 11, s0: 6, s1: 48, a: 0.27 },
  { x: 35.6 * C, y: 19.1 * C, period: 0.5, life: 4.5, rise: 10, s0: 6, s1: 42, a: 0.22 },
];
/** The Cradle Fen: banks of mist drift east, very slowly, between these bounds. */
const FEN = { x0: 3.2 * C, x1: 15.5 * C, y0: 17.6 * C, rows: 4, rowGap: 1.45 * C, banks: 8 };
/** River cells (not the open sea): glints appear on them. */
const RIVER: { x: number; y: number }[] = STATIC_CELLS.filter(
  (c) => c.terrain === "water" && c.x >= 14 && c.x <= 33 && c.y >= 3 && c.y <= 25,
).map((c) => ({ x: c.x * C, y: c.y * C }));
const GLINTS = 26;

const CROW_MIN_S = 40;
const CROW_MAX_S = 90;
const CROW_FLIGHT_S = 11;

export class Ambient {
  private canvas: HTMLCanvasElement;
  private host: AmbientHost;
  private living = false;
  private visible = true;
  private onscreen = true;
  private ticket: Ticket | null = null;
  private cleared = true;
  private sprites: { smoke: HTMLCanvasElement; mist: HTMLCanvasElement; glint: HTMLCanvasElement } | null = null;
  private crowFrames: HTMLImageElement[] = [];
  private crow: { start: number; dir: 1 | -1; y0: number; y1: number } | null = null;
  private nextCrow = 0;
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
      this.nextCrow = performance.now() + (CROW_MIN_S + Math.random() * (CROW_MAX_S - CROW_MIN_S)) * 1000;
      this.loadCrow();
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
    for (const id of cells) path.rect((id % GRID_W) * C, Math.floor(id / GRID_W) * C, C, C);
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

  private loadCrow() {
    if (this.crowFrames.length) return;
    this.crowFrames = ["/ornaments/web/crow_wings_up.webp", "/ornaments/web/crow_wings_down.webp"].map((src) => {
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
      };
    const v = this.host.view();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.setTransform(dpr * v.s, 0, 0, dpr * v.s, dpr * v.tx, dpr * v.ty);
    const view = { x0: -v.tx / v.s, y0: -v.ty / v.s, x1: (w - v.tx) / v.s, y1: (h - v.ty) / v.s };
    const seen = (x: number, y: number, r: number) => x + r > view.x0 && x - r < view.x1 && y + r > view.y0 && y - r < view.y1;
    const t = now / 1000;
    const sp = this.sprites;

    if (this.living) {
      // river glints
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < GLINTS && RIVER.length; i++) {
        const period = 2.2 + hash(i, 7) * 1.4;
        const k = (t + hash(i, 3) * period) / period;
        const cycle = Math.floor(k);
        const ph = k - cycle;
        if (ph > 0.42) continue;
        const a = Math.sin((Math.PI * ph) / 0.42);
        const cell = RIVER[Math.floor(hash(i, cycle) * RIVER.length)];
        const x = cell.x + 4 + hash(cycle, i) * (C - 8);
        const y = cell.y + 4 + hash(cycle + 11, i) * (C - 8);
        if (!seen(x, y, 10)) continue;
        const s = 9 + 5 * a;
        ctx.globalAlpha = 0.5 * a;
        ctx.drawImage(sp.glint, x - s / 2, y - s / 2, s, s);
      }
      ctx.globalCompositeOperation = "source-over";

      // mist over the Cradle Fen
      const span = FEN.x1 - FEN.x0;
      for (let i = 0; i < FEN.banks; i++) {
        const speed = (0.05 + hash(i, 21) * 0.05) * C; // world units / s
        const p = ((t * speed + hash(i, 5) * span) % span) / span; // 0..1 across the fen
        const bw = (4.5 + hash(i, 9) * 2.5) * C;
        const bh = (1.4 + hash(i, 13) * 0.9) * C;
        const x = FEN.x0 + p * span;
        const y = FEN.y0 + (i % FEN.rows) * FEN.rowGap + Math.sin(t * 0.13 + i) * 6 + hash(i, 17) * 12;
        if (!seen(x, y, bw)) continue;
        ctx.globalAlpha = 0.26 * clamp01(Math.min(p, 1 - p) / 0.22);
        ctx.drawImage(sp.mist, x - bw / 2, y - bh / 2, bw, bh);
      }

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
          const x = m.x + (r - 0.5) * 10 + wind * age + Math.sin(age * 0.9 + r * 6) * 5;
          const y = m.y - m.rise * age * (0.85 + r * 0.3);
          const s = m.s0 + (m.s1 - m.s0) * Math.sqrt(u);
          ctx.globalAlpha = m.a * clamp01(u / 0.1) * Math.pow(1 - u, 1.3);
          ctx.drawImage(sp.smoke, x - s / 2, y - s / 2, s, s);
        }
      }
      ctx.globalAlpha = 1;
    }

    // pennants, rippling
    if (flags) {
      const px = 1 / v.s;
      for (const z of this.host.zones()) {
        const mk = z.marker;
        if (mk.kind !== "pennant" || !seen(mk.x, mk.y, 24 * px)) continue;
        const phase = this.living ? t * 3.1 + hash(mk.x, mk.y) * 6.28 : undefined;
        pennant(ctx, mk.x, mk.y, FACTION_BY_ID[z.owner].color, px, phase);
      }
    }

    // the crow
    if (this.living) {
      if (!this.crow && now >= this.nextCrow && this.crowFrames.every((f) => f.complete && f.naturalWidth)) {
        const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
        const y0 = (3 + Math.random() * 14) * C;
        this.crow = { start: now, dir, y0, y1: y0 + (Math.random() - 0.4) * 6 * C };
      }
      const c = this.crow;
      if (c) {
        const u = (now - c.start) / (CROW_FLIGHT_S * 1000);
        if (u >= 1) {
          this.crow = null;
          this.nextCrow = now + (CROW_MIN_S + Math.random() * (CROW_MAX_S - CROW_MIN_S)) * 1000;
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
