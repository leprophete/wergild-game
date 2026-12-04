"use client";

import { useEffect, useRef, useState } from "react";
import { shownForce } from "@/lib/map/veil";
import { GRID_W, HORN_MULTIPLIER, HORN_RALLY_MINUTES, KING_BOUNTY_RENOWN } from "@config/game";
import type { Bounty } from "@/lib/game/score";
import { FACTIONS, FACTION_BY_ID, type FactionId } from "@/lib/factions";
import { hornState, rankedForces, type CellState, type GameEvent, type WarHorn } from "@/lib/map/state";
import { STATIC_CELLS, cellLabel } from "@/lib/map/layout";
import { useNow } from "@/lib/useNow";
import type { Advance, Battle } from "@/lib/map/battles";
import {
  CELL,
  WORLD_H,
  WORLD_W,
  buildOverlayIndex,
  buildDecor,
  loadTerrain,
  buildOverlayIndex as buildIndex,
  buildTerritoryGeometry,
  ownersKey,
  cx,
  cy,
  diffAnimations,
  drawAnimations,
  drawDecor,
  drawOverlay,
  drawTerritory,
  hoverArea,
  rgbaOf,
  countdown,
  WAR_FILL_ALPHA,
  worldToCell,
  type CellAnim,
  type MapMode,
  type Decor,
  type Fonts,
  type MapFilter,
  type OverlayIndex,
  type TerritoryGeometry,
} from "@/lib/map/render";
import { LEVEL_RES, MAX_STRETCH, WorldImagery, type WorldRect } from "@/lib/map/imagery";
import { signalMapReady } from "./MapLoader";
import { Ambient } from "@/lib/map/ambient";

interface Props {
  cells: CellState[];
  myFaction: FactionId | null;
  selectedId: number | null;
  filter: MapFilter;
  events: GameEvent[];
  /** rule 12 (powers): the Kings' bounties of this hour (a crowned seal on the cell, war mode) */
  bounties?: Bounty[];
  /** rule 12 (powers): war horns (a horn seal on the cell, war mode) */
  horns?: WarHorn[];
  seasonTitle: string;
  seasonSub: string;
  onSelect: (id: number | null) => void;
  /** Home page preview: the live map, no input, no tooltip, no zoom buttons. */
  preview?: boolean;
  /** Cells that glow gently (the guided first deployment). */
  highlight?: number[];
  /** Hands the parent a way to draw the whole map elsewhere (the capture for X). */
  onApi?: (api: MapApi) => void;
  /**
   * Illuminations laid over the map in WORLD units (the frame, the rider): they follow the
   * pan and zoom, never catch the pointer. Shown from the md breakpoint only.
   */
  overlay?: React.ReactNode;
  /** World area the view fits and pans within when the overlay is shown (the frame's extent). */
  extent?: WorldRect;
  /** The same from 1200 px wide, where the rider spills out of the frame. */
  extentWide?: WorldRect;
  /** While the mouse is over this world area, the overlay gets data-fade (the rider fades). */
  fadeRect?: WorldRect;
  /** Drawn under the map, with the overlay only: the sea between the map and its frame. */
  underlay?: { src: string; rect: WorldRect };
  /** The hourly score: a golden sheen sweeps these cells once (a new `at` replays it). */
  sheen?: { at: number; cells: number[] };
  /**
   * Framed view: where the frame (underlay.rect) stands on screen, in CSS px from the canvas's
   * top-left, when the whole map is shown. Called on every resize, so the page can line things up
   * with it (the side panel, the tabs and zoom seals inside the frame).
   */
  onFrameRect?: (r: FrameBox) => void;
  /** The Art / War switch (render.ts MapMode). Default: art. */
  mode?: MapMode;
  /** War mode: the battles shown (front lines and markers) and the advance arrows. */
  battles?: Battle[];
  advances?: Advance[];
  selectedBattle?: number | null;
  onBattle?: (id: number) => void;
}

export interface FrameBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The overlay is shown, and the view framed, from this width up (Tailwind md). */
const FRAMED_MIN_WIDTH = 768;
/** From this width the rider is shown, spilling out of the frame (extentWide). */
const RIDER_MIN_WIDTH = 1200;

export interface MapApi {
  /** Draws the whole world at `s` px per world unit, origin at the context's current transform. */
  drawWorld: (ctx: CanvasRenderingContext2D, s: number) => boolean;
  /** Zoom around the centre of the view (k > 1: closer). */
  zoomBy: (k: number) => void;
  /** Back to the whole map. */
  fit: () => void;
  /** An ink stamp crashes on the cell (the player's own deployment). */
  stamp: (cell: number, faction: FactionId) => void;
}

interface View {
  s: number;
  tx: number;
  ty: number;
}

/** Wide screens: a hair of leather kept around the frame (CSS px): the map's box has its ratio. */
const FRAME_MARGIN_PX = 4;
/** Never more than this on screen per cell (CSS px), whatever the screen. */
const MAX_ZOOM_CELL_PX = 140;
/** Canvas backing store: devicePixelRatio, capped (memory on 3× phones). */
const MAX_DPR = 2;
/** Wet ink dries and event countdowns tick: a full redraw this often, no more. */
const SLOW_TICK_MS = 30_000;
/** Margin around a cell repainted with it (selection ticks, dotted borders). */
const PAD = 7;

/** A quill cursor for the map (an SVG cursor, the normal one if the browser refuses it). */
const QUILL = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'><path d='M2 30 L10 20' stroke='#1a120b' stroke-width='1.8' stroke-linecap='round'/><path d='M9 21 C 11 11, 19 4, 30 2 C 28 11, 21 19, 9 21 Z' fill='#F1E6C8' stroke='#2A1F14' stroke-width='1.3' stroke-linejoin='round'/><path d='M10 20 L25 7' stroke='#2A1F14' stroke-width='0.9'/><path d='M14 16 l-3 -1 M17 13 l-3 -1.2 M20 10.4 l-3 -1.3 M16 17.6 l1 2.4 M19 14.8 l1.2 2.4 M22 12 l1.3 2.2' stroke='#2A1F14' stroke-width='0.6'/><path d='M2 30 l1.6 -2.6' stroke='#000' stroke-width='2.2' stroke-linecap='round'/></svg>`,
)}") 2 30, auto`;

/** UTC night: a blue veil, 0 by day, up to NIGHT_MAX between 20:00 and 06:00, 30 min of dusk and of dawn. */
const NIGHT_MAX = 0.35;
export function nightAt(ms: number) {
  const d = new Date(ms);
  const h = d.getUTCHours() + d.getUTCMinutes() / 60;
  const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  // dusk 20:00 → 20:30, dawn 05:30 → 06:00: the day itself is never touched
  const k = h >= 12 ? smooth((h - 20) / 0.5) : 1 - smooth((h - 5.5) / 0.5);
  return NIGHT_MAX * k;
}
/** Watercolour bloom of a cell that changes hands (ms). */
const WASH_MS = 800;

function readFonts(): Fonts {
  const s = getComputedStyle(document.documentElement);
  const v = (n: string, fb: string) => s.getPropertyValue(n).trim() || fb;
  return { cinzel: v("--nf-cinzel", "serif"), book: v("--nf-book", "serif") };
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Dev-only counters, read by the performance check (`window.__wgRender`). */
interface RenderStats {
  full: number;
  region: number;
  lastFullMs: number;
  lastTerritoryMs: number;
  /** number of zones in the last build */
  territoryCells: number;
  geometryBuilds?: number;
}

/**
 * The war map. Rendering is ON DEMAND:
 *  - the parchment (rough.js terrain, river, decor) is drawn once into a cached canvas;
 *  - the territory layer is a second cached canvas, repainted only for cells that changed;
 *  - the screen canvas is recomposed only when something changes (data, pan, zoom, hover,
 *    selection, filter) — never in a permanent loop;
 *  - animations (deploy/conquest/retreat) redraw only their own cells,
 *    stop when they end, and pause while the tab is hidden.
 */
export default function MapCanvas(props: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageryRef = useRef<WorldImagery | null>(null);
  const decorRef = useRef<Decor | null>(null);
  const terrRef = useRef<HTMLCanvasElement | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const resRef = useRef(2);
  const fontsRef = useRef<Fonts | null>(null);
  const crestsRef = useRef<Partial<Record<FactionId, HTMLImageElement>>>({});
  const viewRef = useRef<View>({ s: 1, tx: 0, ty: 0 });
  const sizeRef = useRef({ w: 0, h: 0, dpr: 1 });
  const fittedRef = useRef(false);
  /** the player has panned or zoomed: a resize keeps their view instead of fitting again */
  const touchedRef = useRef(false);
  const hoverRef = useRef<number | null>(null);
  const animsRef = useRef<CellAnim[]>([]);
  const prevCellsRef = useRef<CellState[] | null>(null);
  const indexRef = useRef<OverlayIndex>({ contested: [], garrisons: [], mine: [], veil: null, matches: null, events: [], forces: {} });
  const geoRef = useRef<TerritoryGeometry>({ key: "", zones: [] });
  /**
   * The territory layer, cached for each style: the Art / War switch only swaps which one is
   * drawn (no geometry rebuilt). The style not on screen is brought up to date when idle.
   */
  const terrCache = useRef<Partial<Record<MapMode, { canvas: HTMLCanvasElement; geo: TerritoryGeometry }>>>({});
  const modeRef = useRef<MapMode | null>(null);
  /** the Art / War cross-fade: the old picture, fading out over the new one (300 ms) */
  const fadeRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const layerRef = useRef<HTMLDivElement>(null);
  const underlayRef = useRef<HTMLImageElement | null>(null);
  const framedRef = useRef(false);
  const wideRef = useRef(false);
  /** The world rectangle the view fits and pans within: the frame on wide screens, else the map. */
  const extent = (): WorldRect => {
    const p = propsRef.current;
    if (!framedRef.current || !p.extent) return { x0: 0, y0: 0, x1: WORLD_W, y1: WORLD_H };
    return wideRef.current && p.extentWide ? p.extentWide : p.extent;
  };
  const swordsRef = useRef<HTMLDivElement>(null);
  const syncLayer = () => {
    const v = viewRef.current;
    const el = layerRef.current;
    if (el) el.style.transform = `translate(${v.tx}px, ${v.ty}px) scale(${v.s})`;
    const sw = swordsRef.current;
    if (sw) {
      sw.style.transform = `translate(${v.tx}px, ${v.ty}px) scale(${v.s})`;
      sw.style.setProperty("--s", String(v.s));
    }
  };

  /** Campfires (the living layer): a few of the cells holding the most soldiers. */
  const firesRef = useRef<{ x: number; y: number }[]>([]);
  /** The night veil's strength now (0 by day). Dev: ?night=0.35 forces it. */
  const nightRef = useRef(0);
  const [ready, setReady] = useState(false);
  const pulseRef = useRef(0);

  // --- the living layer (smoke, mist, glints, pennants, score sheen) ---------
  const ambientCanvasRef = useRef<HTMLCanvasElement>(null);
  const ambientRef = useRef<Ambient | null>(null);
  /** The ambient layer draws the (rippling) pennants: living, and no filter fog over the map. */
  const ambientFlags = () => !!ambientRef.current?.isLiving && !indexRef.current.veil;
  /** Living effects: wide screens (the framed map), not the home preview, motion allowed. */
  const updateLiving = () => {
    const a = ambientRef.current;
    if (!a) return;
    const on = framedRef.current && !propsRef.current.preview && !reducedMotion();
    if (on !== a.isLiving) {
      a.setLiving(on);
      invalidate(); // the pennants change layer
    }
  };

  // --- render scheduler -----------------------------------------------------
  const sched = useRef({ raf: 0, full: false, region: new Set<number>() });
  const animTimer = useRef(0);
  const animNext = useRef(new Set<number>());
  const statsRef = useRef<RenderStats>({ full: 0, region: 0, lastFullMs: 0, lastTerritoryMs: 0, territoryCells: 0 });

  /** The part of the world on screen (world units). */
  const visibleRect = (): WorldRect => {
    const { w, h } = sizeRef.current;
    const v = viewRef.current;
    return { x0: -v.tx / v.s, y0: -v.ty / v.s, x1: (w - v.tx) / v.s, y1: (h - v.ty) / v.s };
  };

  const overlayInput = (now: number, view: WorldRect) => {
    const p = propsRef.current;
    return {
      cells: p.cells,
      index: indexRef.current,
      territory: geoRef.current,
      selectedId: p.selectedId,
      hoverId: hoverRef.current,
      now,
      fonts: fontsRef.current!,
      crests: crestsRef.current,
      scale: viewRef.current.s,
      view,
      highlight: p.highlight,
      pulse: pulseRef.current,
      pennants: !ambientFlags(),
      mode: p.mode ?? "art",
      eventSeals: false,
    };
  };

  /**
   * The illustration for a world rectangle. War mode tones it down (≈ CSS sepia(0.5)
   * saturate(0.4) brightness(0.9)) so the Banners' colours read first: a partial desaturation,
   * then a warm multiply. Composite operations rather than ctx.filter: the same result in every
   * browser.
   */
  const drawImagery = (ctx: CanvasRenderingContext2D, rect: WorldRect, devPx: number) => {
    const war = propsRef.current.mode === "war";
    imageryRef.current!.draw(ctx, rect, devPx, war);
    // the toned files (gen-war-images.mjs) are drawn as they are; only while they load is the
    // plain illustration toned here
    if (!war || imageryRef.current!.hasWar()) return;
    const x0 = Math.max(0, rect.x0);
    const y0 = Math.max(0, rect.y0);
    const x1 = Math.min(WORLD_W, rect.x1);
    const y1 = Math.min(WORLD_H, rect.y1);
    if (x1 <= x0 || y1 <= y0) return;
    ctx.save();
    ctx.globalCompositeOperation = "saturation";
    ctx.fillStyle = "rgba(128,128,128,0.6)";
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = "rgb(236,218,188)";
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.restore();
  };

  /**
   * A cell that changes hands: the new Banner's colour spreads like watercolour from the cell's
   * centre (WASH_MS). The territory layer already holds the new colour: outside a growing,
   * ragged circle the cell is repainted as it was (the bare illustration, the old colour).
   */
  const drawWashes = (ctx: CanvasRenderingContext2D, rect: WorldRect, devPx: number) => {
    const now = performance.now();
    for (const a of animsRef.current) {
      if (a.kind !== "conquest") continue;
      const t = (now - a.start) / WASH_MS;
      if (t >= 1 || t < 0) continue;
      const x = cx(a.cell % GRID_W);
      const y = cy(Math.floor(a.cell / GRID_W));
      if (x > rect.x1 || y > rect.y1 || x + CELL < rect.x0 || y + CELL < rect.y0) continue;
      if (propsRef.current.mode === "war") {
        drawWarConquest(ctx, a, t, x, y, devPx);
        continue;
      }
      const k = 1 - Math.pow(1 - t, 2.2);
      const r = k * CELL * 0.78;
      const mx = x + CELL / 2;
      const my = y + CELL / 2;
      const ragged = (c: CanvasRenderingContext2D) => {
        for (let i = 0; i <= 20; i++) {
          const ang = (i / 20) * Math.PI * 2;
          const rr = r * (1 + 0.1 * Math.sin(ang * 5 + a.cell) + 0.06 * Math.sin(ang * 9 + a.cell * 1.7));
          const px = mx + Math.cos(ang) * rr;
          const py = my + Math.sin(ang) * rr;
          if (i) c.lineTo(px, py);
          else c.moveTo(px, py);
        }
        c.closePath();
      };
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, CELL, CELL);
      ctx.clip();
      ctx.beginPath();
      ctx.rect(x - CELL, y - CELL, CELL * 3, CELL * 3);
      ragged(ctx);
      ctx.clip("evenodd");
      drawImagery(ctx, { x0: x, y0: y, x1: x + CELL, y1: y + CELL }, devPx);
      if (a.from) {
        ctx.globalCompositeOperation = "multiply";
        ctx.fillStyle = rgbaOf(FACTION_BY_ID[a.from].color, 0.42);
        ctx.fillRect(x, y, CELL, CELL);
      }
      ctx.restore();
      // the wet rim of the spreading pigment
      if (a.to && r > 1) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, CELL, CELL);
        ctx.clip();
        ctx.beginPath();
        ragged(ctx);
        ctx.globalCompositeOperation = "multiply";
        ctx.strokeStyle = rgbaOf(FACTION_BY_ID[a.to].color, 0.7 * (1 - t));
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.restore();
      }
    }
  };

  /**
   * War mode, a cell changes hands (800 ms): a white flash, then the new colour fills the cell
   * from its centre (a growing square; outside it, the cell as it was: toned illustration and the
   * old Banner's fill).
   */
  const drawWarConquest = (ctx: CanvasRenderingContext2D, a: CellAnim, t: number, x: number, y: number, devPx: number) => {
    const k = 1 - Math.pow(1 - Math.min(1, Math.max(0, (t - 0.15) / 0.85)), 2);
    const h = (k * CELL) / 2;
    const mx = x + CELL / 2;
    const my = y + CELL / 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, CELL, CELL);
    ctx.rect(mx - h, my - h, h * 2, h * 2);
    ctx.clip("evenodd");
    drawImagery(ctx, { x0: x, y0: y, x1: x + CELL, y1: y + CELL }, devPx);
    if (a.from) {
      ctx.fillStyle = rgbaOf(FACTION_BY_ID[a.from].color, WAR_FILL_ALPHA);
      ctx.fillRect(x, y, CELL, CELL);
    }
    ctx.restore();
    // the flash: white, fading out over the first 30 %
    if (t < 0.3) {
      ctx.fillStyle = `rgba(255,255,255,${0.85 * (1 - t / 0.3)})`;
      ctx.fillRect(x, y, CELL, CELL);
    }
    // the burn: the cell's edges char, glowing orange then black, and cool down
    if (t > 0.1) {
      const b = Math.min(1, (t - 0.1) / 0.9);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, CELL, CELL);
      ctx.clip();
      ctx.lineWidth = CELL * 0.22 * (1 - b * 0.5);
      ctx.strokeStyle = `rgba(${Math.round(255 - 215 * b)},${Math.round(120 - 100 * b)},${Math.round(20 - 10 * b)},${0.75 * (1 - b)})`;
      ctx.strokeRect(x, y, CELL, CELL);
      ctx.restore();
    }
  };

  /** Illustration + decor + watercolour for a world rectangle (the canvas may be clipped to it). */
  const drawBase = (ctx: CanvasRenderingContext2D, rect: WorldRect, devPx?: number) => {
    const { dpr } = sizeRef.current;
    const v = viewRef.current;
    const p = propsRef.current;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    // wide screens: the sea runs on from the map to its illuminated frame
    const under = underlayRef.current;
    if (framedRef.current && p.underlay && under?.complete && under.naturalWidth) {
      const r = p.underlay.rect;
      const w = r.x1 - r.x0;
      const h = r.y1 - r.y0;
      // stop under the frame's band: its outer edge is not straight (1–3 % in), so the
      // rectangle of sea must never peek out around it
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x0 + w * 0.04, r.y0 + h * 0.045, w * 0.92, h * 0.91);
      ctx.clip();
      ctx.drawImage(under, r.x0, r.y0, w, h);
      ctx.restore();
    }
    drawImagery(ctx, rect, devPx ?? dpr * v.s);
    // watercolour bands: multiply, like pigment on paper (soft by nature: a cached layer)
    const terr = terrRef.current!;
    const R = resRef.current;
    const x0 = Math.max(0, rect.x0);
    const y0 = Math.max(0, rect.y0);
    const x1 = Math.min(WORLD_W, rect.x1);
    const y1 = Math.min(WORLD_H, rect.y1);
    if (x1 > x0 && y1 > y0) {
      // art: pigment on paper (multiply); war: a plain 45 % fill over the toned illustration
      ctx.globalCompositeOperation = p.mode === "war" ? "source-over" : "multiply";
      ctx.drawImage(terr, x0 * R, y0 * R, (x1 - x0) * R, (y1 - y0) * R, x0, y0, x1 - x0, y1 - y0);
      ctx.globalCompositeOperation = "source-over";
    }
    drawWashes(ctx, rect, devPx ?? dpr * v.s);
    // night (UTC): a blue veil, multiplied like a wash, over the sea and the land, under the frame
    const n = nightRef.current;
    if (n > 0.003) {
      ctx.save();
      ctx.beginPath();
      if (framedRef.current && p.underlay) {
        const r = p.underlay.rect;
        const w = r.x1 - r.x0;
        const h = r.y1 - r.y0;
        ctx.rect(r.x0 + w * 0.04, r.y0 + h * 0.045, w * 0.92, h * 0.91);
      } else ctx.rect(0, 0, WORLD_W, WORLD_H);
      ctx.clip();
      ctx.globalCompositeOperation = "multiply";
      ctx.fillStyle = `rgba(28, 44, 96, ${n})`;
      ctx.fillRect(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0);
      ctx.restore();
    }
    // towers, names, cartouche, compass: vector, redrawn at this zoom
    // with the illuminated frame (wide screens) the cartouche and the compass live on the frame
    drawDecor(ctx, decorRef.current!, fontsRef.current!, p.seasonTitle, p.seasonSub, !(framedRef.current && p.overlay));
  };

  const renderFull = (ctx: CanvasRenderingContext2D, t: number) => {
    const { dpr } = sizeRef.current;
    const v = viewRef.current;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // transparent around the map: the page's leather shows through
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.setTransform(dpr * v.s, 0, 0, dpr * v.s, dpr * v.tx, dpr * v.ty);
    const view = visibleRect();
    drawBase(ctx, view);
    animsRef.current = drawAnimations(ctx, animsRef.current, t);
    drawOverlay(ctx, overlayInput(Date.now(), view), t);
  };

  /** Repaints only the given cells (plus a small margin): used by hover and the animations. */
  const renderRegion = (ctx: CanvasRenderingContext2D, ids: Set<number>, t: number) => {
    const { dpr } = sizeRef.current;
    const v = viewRef.current;
    ctx.setTransform(dpr * v.s, 0, 0, dpr * v.s, dpr * v.tx, dpr * v.ty);
    ctx.save();
    ctx.beginPath();
    const touched = new Set<number>();
    const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const id of ids) {
      const x = cx(id % GRID_W) - PAD;
      const y = cy(Math.floor(id / GRID_W)) - PAD;
      ctx.rect(x, y, CELL + PAD * 2, CELL + PAD * 2);
      box.x0 = Math.min(box.x0, x);
      box.y0 = Math.min(box.y0, y);
      box.x1 = Math.max(box.x1, x + CELL + PAD * 2);
      box.y1 = Math.max(box.y1, y + CELL + PAD * 2);
      touched.add(id);
      // neighbours share the padded margin: redraw their marks too
      for (const n of [id - 1, id + 1, id - GRID_W, id + GRID_W]) if (n >= 0 && n < GRID_W * 30) touched.add(n);
    }
    ctx.clip();
    ctx.clearRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
    drawBase(ctx, box);
    animsRef.current = drawAnimations(ctx, animsRef.current, t);
    drawOverlay(ctx, overlayInput(Date.now(), visibleRect()), t, touched);
    ctx.restore();
  };

  const frame = (t: number) => {
    const s = sched.current;
    s.raf = 0;
    const canvas = canvasRef.current;
    if (!canvas || !imageryRef.current || !decorRef.current || !terrRef.current || !fontsRef.current) return;
    if (document.hidden) {
      s.full = true; // repaint everything when the tab comes back
      return;
    }
    const ctx = canvas.getContext("2d")!;
    const before = animsRef.current.map((a) => a.cell);
    const t0 = performance.now();
    if (s.full) {
      renderFull(ctx, t);
      // the first real picture of the map: the loading screen may go
      if (!propsRef.current.preview) signalMapReady();
      statsRef.current.full++;
      statsRef.current.lastFullMs = performance.now() - t0;
    } else if (s.region.size) {
      renderRegion(ctx, s.region, t);
      statsRef.current.region++;
    }
    s.full = false;
    s.region = new Set();
    // the living layer follows the map in the same frame (pennants on pan and zoom)
    ambientRef.current?.draw();
    // keep animating only the cells still in motion; repaint the ones that just ended once
    const alive = new Set(animsRef.current.map((a) => a.cell));
    for (const c of before) if (!alive.has(c)) invalidate([c]); // ended: one last clean repaint
    // still moving: the next frame in 1/30 s (animations never run faster than 30 fps)
    if (alive.size) {
      for (const c of alive) animNext.current.add(c);
      if (!animTimer.current)
        animTimer.current = window.setTimeout(() => {
          animTimer.current = 0;
          const ids = animNext.current;
          animNext.current = new Set();
          invalidate(ids);
        }, 33);
    }
  };


  /** Ask for a repaint: everything (default) or only some cells. Coalesced into one frame. */
  const invalidate = (cells?: Iterable<number>) => {
    const s = sched.current;
    if (cells) for (const c of cells) s.region.add(c);
    else s.full = true;
    if (!s.raf && typeof document !== "undefined" && !document.hidden) s.raf = requestAnimationFrame(frame);
  };

  // --- view helpers ---------------------------------------------------------
  /** Wide screens: leather kept free around the frame. */
  const margin = () => (framedRef.current && !propsRef.current.preview ? FRAME_MARGIN_PX : 0);
  const fitScale = () => {
    const { w, h } = sizeRef.current;
    const e = extent();
    const m = margin() * 2;
    return Math.min((w - m) / (e.x1 - e.x0), (h - m) / (e.y1 - e.y0));
  };
  /** The closest zoom that stays sharp: the 4× master, stretched at most MAX_STRETCH on this screen. */
  const maxScale = () => Math.min(MAX_ZOOM_CELL_PX / CELL, (LEVEL_RES.l4 * MAX_STRETCH) / sizeRef.current.dpr);
  const clampView = (v: View): View => {
    const { w, h } = sizeRef.current;
    const e = extent();
    const min = fitScale() * 0.9;
    const max = Math.max(min, maxScale());
    const s = Math.min(max, Math.max(min, v.s));
    const mw = (e.x1 - e.x0) * s;
    const mh = (e.y1 - e.y0) * s;
    const pad = 40;
    // screen position of the extent's top-left corner, centred when it fits, else kept in reach
    // when it fits: the frame itself centred (the rider spills out on the left), as far as the
    // extent allows; else the extent centred
    const fr = framedRef.current ? propsRef.current.underlay?.rect : undefined;
    const centred = fr ? Math.min(w - mw, Math.max(0, (w - (fr.x1 - fr.x0) * s) / 2 - (fr.x0 - e.x0) * s)) : (w - mw) / 2;
    const sx = mw <= w ? centred : Math.min(pad, Math.max(w - mw - pad, v.tx + e.x0 * s));
    const sy = mh <= h ? (h - mh) / 2 : Math.min(pad, Math.max(h - mh - pad, v.ty + e.y0 * s));
    return { s, tx: sx - e.x0 * s, ty: sy - e.y0 * s };
  };
  const setView = (v: View) => {
    viewRef.current = clampView(v);
    syncLayer();
    invalidate();
  };
  const zoomAt = (px: number, py: number, wanted: number) => {
    const v = viewRef.current;
    // clamp first, so the point under the cursor stays put at the zoom limits
    const ns = Math.min(Math.max(fitScale() * 0.9, maxScale()), Math.max(fitScale() * 0.9, wanted));
    const wx = (px - v.tx) / v.s;
    const wy = (py - v.ty) / v.s;
    setView({ s: ns, tx: px - wx * ns, ty: py - wy * ns });
  };
  const fit = () => {
    const { w, h } = sizeRef.current;
    // On narrow screens open at a readable zoom centred on the player's homeland.
    const s = fitScale();
    const mine = propsRef.current.myFaction;
    if (w < 700 && !propsRef.current.preview) {
      const ns = Math.max(s, h / WORLD_H);
      const b = mine ? FACTION_BY_ID[mine].base : null;
      const fx = b ? cx(b.x + 1) : WORLD_W / 2;
      const fy = b ? cy(b.y + 1) : WORLD_H / 2;
      setView({ s: ns, tx: w / 2 - fx * ns, ty: h / 2 - fy * ns });
    } else setView({ s, tx: 0, ty: 0 });
  };

  // --- one-time setup: fonts, crests, the cached parchment --------------------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const fonts = readFonts();
      fontsRef.current = fonts;
      await Promise.all([
        document.fonts.load(`600 22px ${fonts.cinzel}`),
        document.fonts.load(`italic 15px ${fonts.book}`),
        document.fonts.load(`15px ${fonts.book}`),
      ]).catch(() => {});
      await Promise.all(
        FACTIONS.map(
          (f) =>
            new Promise<void>((res) => {
              const img = new Image();
              img.onload = () => res();
              img.onerror = () => res();
              img.src = f.crest;
              crestsRef.current[f.id] = img;
            }),
        ),
      );
      // the illustration: overview level first; sharper levels and tiles come with the zoom
      const imagery = new WorldImagery(() => invalidate());
      const firstWar = propsRef.current.mode === "war";
      if (!(await imagery.init(firstWar ? "war" : "art")) || cancelled) return;
      const mobile = Math.min(window.innerWidth, window.innerHeight) < 700;
      if (!mobile) imagery.prefetchMedium(firstWar);
      imageryRef.current = imagery;
      decorRef.current = buildDecor();
      loadTerrain(() => invalidate());
      // the watercolour layer is soft by nature: a modest cached resolution is enough
      const R = mobile ? 1.3 : 2;
      resRef.current = R;
      const layer = () => {
        const c = document.createElement("canvas");
        c.width = Math.round(WORLD_W * R);
        c.height = Math.round(WORLD_H * R);
        return { canvas: c, geo: { key: "", zones: [] } as TerritoryGeometry };
      };
      terrCache.current = { art: layer(), war: layer() };
      terrRef.current = terrCache.current[propsRef.current.mode ?? "art"]!.canvas;
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
    // set up once: invalidate() only reads refs, so it must not restart this effect on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- data changes: repaint only the cells that changed ---------------------
  useEffect(() => {
    if (!ready || !terrRef.current) return;
    const prev = prevCellsRef.current;
    const t0 = performance.now();
    // frontiers, gradients and crests: rebuilt only when an owner changes, once per style;
    // the Art / War switch takes the other cached layer as it is
    const mode = props.mode ?? "art";
    const owners = ownersKey(props.cells);
    const build = (m: MapMode) => {
      const slot = terrCache.current[m]!;
      if (slot.geo.key === m + owners) return;
      slot.geo = buildTerritoryGeometry(props.cells, m);
      drawTerritory(slot.canvas, resRef.current, slot.geo, m);
      statsRef.current.geometryBuilds = (statsRef.current.geometryBuilds ?? 0) + 1;
    };
    build(mode);
    const slot = terrCache.current[mode]!;
    terrRef.current = slot.canvas;
    geoRef.current = slot.geo;
    statsRef.current.territoryCells = slot.geo.zones.length;
    // the other style, when the browser is idle, so a later switch finds it ready
    const other: MapMode = mode === "war" ? "art" : "war";
    const idle = (window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 200))) as (f: () => void) => number;
    const cancelIdle = (window.cancelIdleCallback ?? window.clearTimeout) as (id: number) => void;
    const idleId = idle(() => build(other));
    // the switch itself: the old picture fades out over the new one (opacity only, 300 ms)
    const switched = modeRef.current !== null && modeRef.current !== mode;
    modeRef.current = mode;
    const fade = fadeRef.current;
    const main = canvasRef.current;
    if (switched && fade && main && !reducedMotion()) {
      fade.width = main.width;
      fade.height = main.height;
      fade.getContext("2d")!.drawImage(main, 0, 0);
      fade.style.transition = "none";
      fade.style.opacity = "1";
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          fade.style.transition = "opacity 300ms ease";
          fade.style.opacity = "0";
        }),
      );
    }
    if (prev && prev !== props.cells) {
      if (!reducedMotion()) {
        animsRef.current = [...animsRef.current, ...diffAnimations(prev, props.cells, performance.now())];
      }
    }
    statsRef.current.lastTerritoryMs = performance.now() - t0;
    prevCellsRef.current = props.cells;
    invalidate();
    return () => cancelIdle(idleId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, props.cells, props.mode]);

  // campfires: 4 cells picked (stably, by a hash) among the 10 holding the most soldiers; they
  // move only when that top 10 changes. Base camps and water excepted.
  useEffect(() => {
    const top = props.cells
      .filter((c) => STATIC_CELLS[c.id].terrain !== "water" && !STATIC_CELLS[c.id].baseOf)
      .map((c) => ({ id: c.id, f: Object.values(c.forces).reduce((a, v) => a + (v ?? 0), 0) }))
      .filter((c) => c.f > 0)
      .sort((a, b) => b.f - a.f || a.id - b.id)
      .slice(0, 10);
    const h = (id: number) => (Math.imul(id + 7, 2654435761) >>> 0) / 4294967296;
    firesRef.current = top
      .sort((a, b) => h(a.id) - h(b.id))
      .slice(0, 4)
      .map(({ id }) => ({ x: cx(id % GRID_W) + CELL * 0.3, y: cy(Math.floor(id / GRID_W)) + CELL * 0.74 }));
  }, [props.cells]);

  // overlay lists (contested, mine, filter fog): once per data or filter change, never per frame
  useEffect(() => {
    indexRef.current = buildOverlayIndex(props.cells, props.events, props.filter, Date.now());
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.cells, props.events, props.filter]);

  useEffect(() => {
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.selectedId]);

  // --- slow clock: wet ink dries and countdowns tick (no permanent animation) ----
  useEffect(() => {
    if (!ready) return;
    const sc = sched.current;
    const slow = setInterval(() => {
      if (!document.hidden && (indexRef.current.mine.length || indexRef.current.events.length)) invalidate();
    }, SLOW_TICK_MS);
    const onVisibility = () => {
      ambientRef.current?.setVisible(!document.hidden);
      if (document.hidden) {
        cancelAnimationFrame(sc.raf);
        sc.raf = 0;
      } else invalidate();
    };
    document.addEventListener("visibilitychange", onVisibility);
    if (process.env.NODE_ENV !== "production") {
      (window as unknown as { __wgRender: RenderStats }).__wgRender = statsRef.current;
    }
    return () => {
      clearInterval(slow);
      document.removeEventListener("visibilitychange", onVisibility);
      cancelAnimationFrame(sc.raf);
      sc.raf = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // --- night (UTC): the veil follows the hour, checked once a minute (a repaint only if it moved) ---
  useEffect(() => {
    if (!ready) return;
    const forced = process.env.NODE_ENV !== "production" ? new URLSearchParams(location.search).get("night") : null;
    const update = () => {
      const n = forced !== null ? Math.min(0.35, Number(forced) || 0.35) : nightAt(Date.now());
      if (Math.abs(n - nightRef.current) > 0.002) {
        nightRef.current = n;
        invalidate();
      }
    };
    update();
    const timer = setInterval(update, 60_000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // --- the living layer: created once; paused off screen, hidden tab, reduced motion ---
  useEffect(() => {
    const cv = ambientCanvasRef.current;
    const wrap = wrapRef.current;
    if (!cv || !wrap || props.preview) return;
    const a = new Ambient(cv, {
      view: () => viewRef.current,
      size: () => sizeRef.current,
      zones: () => geoRef.current.zones,
      pennants: ambientFlags,
      night: () => nightRef.current,
      fires: () => firesRef.current,
      fronts: () => (propsRef.current.mode === "war" ? (propsRef.current.battles ?? []).map((b) => b.along) : []),
    });
    ambientRef.current = a;
    a.setVisible(!document.hidden);
    updateLiving();
    // the CSS animations of the map's layers (the fronts' glow) pause with the rest
    let onscreen = true;
    const pause = () => (wrap.dataset.paused = document.hidden || !onscreen ? "1" : "0");
    const io = new IntersectionObserver(
      ([e]) => {
        onscreen = e.isIntersecting;
        a.setOnscreen(onscreen);
        pause();
      },
      { threshold: 0 },
    );
    io.observe(wrap);
    document.addEventListener("visibilitychange", pause);
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    mq.addEventListener("change", updateLiving);
    if (process.env.NODE_ENV !== "production") (window as unknown as { __wgAmbient: Ambient }).__wgAmbient = a;
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", pause);
      mq.removeEventListener("change", updateLiving);
      a.destroy();
      ambientRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the hourly score: the sheen, once per score tick (keyed on `at`: the parent passes a new
  // object on every render) and never with reduced motion
  useEffect(() => {
    if (!props.sheen || reducedMotion()) return;
    ambientRef.current?.sheenOver(props.sheen.cells);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.sheen?.at]);

  // --- the capture: the whole map drawn into another canvas -------------------
  useEffect(() => {
    if (!ready) return;
    // dev: play the ink animations on demand (window.__wgInk.stamp(id, "goblins"), .wash(id, from, to))
    if (process.env.NODE_ENV !== "production")
      (window as unknown as { __wgInk: object }).__wgInk = {
        stamp: (cell: number, f: FactionId) => {
          animsRef.current = [...animsRef.current, { cell, kind: "stamp", from: null, to: f, start: performance.now() }];
          invalidate([cell]);
        },
        wash: (cell: number, from: FactionId | null, to: FactionId) => {
          animsRef.current = [...animsRef.current, { cell, kind: "conquest", from, to, start: performance.now() }];
          invalidate([cell]);
        },
      };
    if (!props.onApi) return;
    props.onApi({
      drawWorld: (ctx, s) => {
        if (!imageryRef.current || !decorRef.current || !terrRef.current || !fontsRef.current) return false;
        const p = propsRef.current;
        const rect = { x0: 0, y0: 0, x1: WORLD_W, y1: WORLD_H };
        drawBase(ctx, rect, s);
        drawOverlay(
          ctx,
          {
            cells: p.cells,
            index: buildIndex(p.cells, p.events, "all", Date.now()),
            territory: geoRef.current,
            selectedId: null,
            hoverId: null,
            now: Date.now(),
            fonts: fontsRef.current,
            crests: crestsRef.current,
            scale: s,
            view: rect,
            mode: p.mode,
          },
          0,
        );
        return true;
      },
      zoomBy: (k) => {
        touchedRef.current = true;
        const { w, h } = sizeRef.current;
        zoomAt(w / 2, h / 2, viewRef.current.s * k);
      },
      fit: () => {
        touchedRef.current = false;
        fit();
      },
      stamp: (cell, faction) => {
        if (reducedMotion()) return;
        animsRef.current = [...animsRef.current, { cell, kind: "stamp", from: null, to: faction, start: performance.now() }];
        invalidate([cell]);
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // --- the guided first deployment: the cells you may deploy on glow gently ---------
  // A slow pulse (about 12 repaints a second, only those cells), and only while the guide runs.
  const highlightKey = (props.highlight ?? []).join(",");
  useEffect(() => {
    const ids = propsRef.current.highlight ?? [];
    if (!ready) return;
    invalidate();
    if (!ids.length) return;
    const still = reducedMotion();
    pulseRef.current = still ? 0.6 : 0;
    if (still) return;
    const t0 = performance.now();
    const timer = setInterval(() => {
      if (document.hidden) return;
      pulseRef.current = 0.5 - 0.5 * Math.cos(((performance.now() - t0) / 1800) * Math.PI * 2);
      invalidate(ids);
    }, 85);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, highlightKey]);

  // --- size ---------------------------------------------------------------
  useEffect(() => {
    const wrap = wrapRef.current!;
    const canvas = canvasRef.current!;
    const measure = () => {
      const r = wrap.getBoundingClientRect();
      const framed = !!propsRef.current.extent && window.innerWidth >= FRAMED_MIN_WIDTH;
      const wide = framed && window.innerWidth >= RIDER_MIN_WIDTH;
      // crossing a breakpoint: fit again
      if (framed !== framedRef.current || wide !== wideRef.current) fittedRef.current = false;
      framedRef.current = framed;
      wideRef.current = wide;
      const u = propsRef.current.underlay;
      if (framed && u && !underlayRef.current) {
        const img = new Image();
        img.decoding = "async";
        img.onload = () => invalidate();
        img.src = u.src;
        underlayRef.current = img;
      }
      const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
      sizeRef.current = { w: r.width, h: r.height, dpr };
      updateLiving();
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      if ((!fittedRef.current || !touchedRef.current) && r.width > 0) {
        fit();
        fittedRef.current = true;
      } else setView(viewRef.current);
      // where the frame stands when the whole map is shown (the page lines things up with it)
      const onRect = propsRef.current.onFrameRect;
      if (onRect && framed && u && r.width > 0) {
        const sFit = fitScale();
        const v = clampView({ s: sFit, tx: 0, ty: 0 });
        onRect({
          left: Math.round(v.tx + u.rect.x0 * sFit),
          top: Math.round(v.ty + u.rect.y0 * sFit),
          right: Math.round(v.tx + u.rect.x1 * sFit),
          bottom: Math.round(v.ty + u.rect.y1 * sFit),
        });
      }
    };
    const ro = new ResizeObserver(measure);
    ro.observe(wrap);
    // moving the window to a screen with another pixel density: re-measure (sharpness, zoom limit)
    let mq: MediaQueryList | null = null;
    const watchDpr = () => {
      mq?.removeEventListener("change", onDpr);
      mq = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      mq.addEventListener("change", onDpr);
    };
    const onDpr = () => {
      measure();
      watchDpr();
    };
    watchDpr();
    return () => {
      ro.disconnect();
      mq?.removeEventListener("change", onDpr);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- input: pan, pinch, wheel, tap ----------------------------------------
  useEffect(() => {
    if (propsRef.current.preview) return;
    const canvas = canvasRef.current!;
    const pointers = new Map<number, { x: number; y: number }>();
    let tap: { x: number; y: number; time: number; moved: boolean } | null = null;
    let pinch: { dist: number; s: number; mx: number; my: number } | null = null;

    const local = (e: PointerEvent | WheelEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const pickCell = (x: number, y: number) => {
      const v = viewRef.current;
      return worldToCell((x - v.tx) / v.s, (y - v.ty) / v.s);
    };
    const tip = tipRef.current;
    const fmt = (n: number) => n.toLocaleString("en-US");
    const fillTip = (id: number | null) => {
      if (!tip) return;
      if (id === null || STATIC_CELLS[id].terrain === "water") {
        tip.style.display = "none";
        return;
      }
      const c = propsRef.current.cells[id];
      tip.replaceChildren();
      // one line: "E-8 · held by ● The Goblins · 623 vs 410 ● The Wretches"
      const ranked = c ? rankedForces(c) : [];
      const banner = (f: FactionId) => {
        const el = document.createElement("span");
        el.className = "whitespace-nowrap";
        const dot = document.createElement("i");
        dot.className = "mr-1 inline-block h-2 w-2 rounded-full ring-1 ring-parchment/50 align-[1px]";
        dot.style.background = FACTION_BY_ID[f].color;
        el.append(dot, FACTION_BY_ID[f].name);
        return el;
      };
      const line = document.createElement("div");
      line.className = "whitespace-nowrap";
      const label = document.createElement("span");
      label.className = "text-gold";
      label.textContent = cellLabel(id);
      line.append(label, " · ");
      if (!ranked.length) line.append("unclaimed");
      else {
        if (c.owner) line.append("held by ", banner(c.owner));
        else line.append("no lord");
        const first = ranked.find((r) => r.faction === c.owner) ?? ranked[0];
        const second = ranked.find((r) => r !== first);
        const num = (f: FactionId, n: number) => {
          const b = document.createElement("b");
          b.className = "font-semibold text-parchment";
          b.textContent = shownForce(f, n);
          return b;
        };
        line.append(" · ", num(first.faction, first.force));
        if (second) line.append(" vs ", num(second.faction, second.force), " ", banner(second.faction));
        else line.append(" soldiers");
      }
      tip.append(line);
      if (c && c.mine > 0) {
        const mine = document.createElement("div");
        mine.className = "mt-0.5 border-t border-gold/25 pt-0.5 text-gold";
        mine.textContent = `Mine: ${fmt(c.mine)}`;
        tip.append(mine);
      }
      tip.style.display = "block";
    };
    const placeTip = (x: number, y: number) => {
      if (!tip || tip.style.display === "none") return;
      const { w } = sizeRef.current;
      const left = x + 16 + tip.offsetWidth > w ? x - 12 - tip.offsetWidth : x + 16;
      tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(y + 14)}px)`;
    };

    const pinchState = () => {
      const [a, b] = [...pointers.values()];
      return { dist: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    };

    const down = (e: PointerEvent) => {
      fillTip(null); // dragging or touching: no tooltip
      canvas.setPointerCapture(e.pointerId);
      const p = local(e);
      pointers.set(e.pointerId, p);
      if (pointers.size === 1) tap = { ...p, time: performance.now(), moved: false };
      if (pointers.size === 2) {
        pinch = { ...pinchState(), s: viewRef.current.s };
        if (tap) tap.moved = true;
      }
    };
    const move = (e: PointerEvent) => {
      const p = local(e);
      if (!pointers.has(e.pointerId)) {
        if (e.pointerType === "mouse") {
          const fr = propsRef.current.fadeRect;
          const layer = layerRef.current;
          if (fr && layer) {
            const v = viewRef.current;
            const wx = (p.x - v.tx) / v.s;
            const wy = (p.y - v.ty) / v.s;
            const over = wx >= fr.x0 && wx <= fr.x1 && wy >= fr.y0 && wy <= fr.y1;
            if (over !== (layer.dataset.fade === "1")) layer.dataset.fade = over ? "1" : "0";
          }
          const h = pickCell(p.x, p.y);
          if (h !== hoverRef.current) {
            const old = hoverRef.current;
            hoverRef.current = h;
            fillTip(h);
            // hover only touches the small grid around the old and the new cell
            invalidate([...hoverArea(old), ...hoverArea(h)]);
          }
          placeTip(p.x, p.y);
        }
        return;
      }
      const prev = pointers.get(e.pointerId)!;
      pointers.set(e.pointerId, p);
      touchedRef.current = true;
      if (pointers.size === 1) {
        const v = viewRef.current;
        setView({ s: v.s, tx: v.tx + p.x - prev.x, ty: v.ty + p.y - prev.y });
        if (tap && Math.hypot(p.x - tap.x, p.y - tap.y) > 6) tap.moved = true;
      } else if (pointers.size === 2 && pinch) {
        const ps = pinchState();
        const v = viewRef.current;
        viewRef.current = clampView({ s: v.s, tx: v.tx + ps.mx - pinch.mx, ty: v.ty + ps.my - pinch.my });
        zoomAt(ps.mx, ps.my, pinch.s * (ps.dist / pinch.dist));
        pinch.mx = ps.mx;
        pinch.my = ps.my;
      }
    };
    const up = (e: PointerEvent) => {
      const p = local(e);
      if (pointers.size === 1 && tap && !tap.moved && performance.now() - tap.time < 500) {
        propsRef.current.onSelect(pickCell(p.x, p.y));
      }
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 0) tap = null;
    };
    const leave = () => {
      fillTip(null);
      if (hoverRef.current !== null) {
        const old = hoverRef.current;
        hoverRef.current = null;
        invalidate(hoverArea(old));
      }
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      touchedRef.current = true;
      const p = local(e);
      const k = e.ctrlKey ? 0.01 : 0.0018; // trackpad pinch arrives as ctrl+wheel
      zoomAt(p.x, p.y, viewRef.current.s * Math.exp(-e.deltaY * k));
    };

    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("pointerleave", leave);
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("wheel", wheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const war = props.mode === "war" && !props.preview;
  const battles = props.battles ?? [];
  const advances = props.advances ?? [];
  const events = props.preview ? [] : props.events.filter((e) => e.zone);
  // the layers mount once the map is ready, and the seals change: place them at once
  useEffect(() => {
    if (ready) syncLayer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, events.map((e) => e.id).join()]);

  return (
    <div ref={wrapRef} className="absolute inset-0 overflow-hidden">
      {props.overlay && (
        <div
          ref={layerRef}
          aria-hidden
          data-fade="0"
          className="map-illuminations pointer-events-none absolute left-0 top-0 z-[4] hidden origin-top-left md:block"
          style={{ width: WORLD_W, height: WORLD_H }}
        >
          {props.overlay}
        </div>
      )}
      {!props.preview && (
        <canvas ref={ambientCanvasRef} aria-hidden className="pointer-events-none absolute inset-0 z-[3] h-full w-full" />
      )}
      {/* war mode, over the map in world units (they follow pan and zoom): the advance arrows,
          the front lines (a static glow that only breathes in opacity), one small seal per battle
          (name and % on hover, the panel on click), and the events' marks on their zones. Always
          mounted: the Art / War switch only fades this layer in or out. */}
      {!props.preview && ready && (
        <div
          ref={swordsRef}
          data-war={war ? "1" : "0"}
          className="war-layer pointer-events-none absolute left-0 top-0 z-[3] origin-top-left"
          style={{ width: WORLD_W, height: WORLD_H }}
        >
          <svg aria-hidden className="absolute left-0 top-0 overflow-visible" width={WORLD_W} height={WORLD_H}>
            <defs>
              {advances.map((a) => (
                <marker key={a.faction} id={`adv-${a.faction}`} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                  <path d="M0 0L10 5L0 10z" fill={FACTION_BY_ID[a.faction].color} stroke="#1a120a" strokeWidth="1" />
                </marker>
              ))}
            </defs>
            {advances.map((a) => (
              <g key={a.faction}>
                <path d={a.path} fill="none" stroke="#1a120a" strokeOpacity="0.6" strokeWidth="5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                <path
                  d={a.path}
                  fill="none"
                  stroke={FACTION_BY_ID[a.faction].color}
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray="8 5"
                  vectorEffect="non-scaling-stroke"
                  markerEnd={`url(#adv-${a.faction})`}
                />
              </g>
            ))}
          </svg>
          {/* the glow: a wide, faint orange stroke, no blur; its own layer, so its breathing is
              an opacity change the compositor does alone */}
          <svg aria-hidden className="front-glow-layer absolute left-0 top-0 overflow-visible" width={WORLD_W} height={WORLD_H}>
            {battles.map((b) => (
              <path key={b.id} d={b.path} fill="none" stroke="#ff8a1e" strokeOpacity="0.35" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          <svg aria-hidden className="absolute left-0 top-0 overflow-visible" width={WORLD_W} height={WORLD_H}>
            {battles.map((b) => (
              <g key={b.id}>
                <path d={b.path} fill="none" stroke="#1a0d05" strokeOpacity="0.8" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                <path d={b.path} fill="none" stroke="#ffb347" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              </g>
            ))}
          </svg>
          {battles.map((b) => {
            const pa = Math.round((b.forceA / (b.forceA + b.forceB || 1)) * 1000) / 10;
            const [x, y] = b.along[Math.floor(b.along.length / 2)] ?? b.center;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => props.onBattle?.(b.id)}
                aria-pressed={props.selectedBattle === b.id}
                aria-label={`${b.name}: ${FACTION_BY_ID[b.a].name} ${pa.toFixed(1)}%, ${FACTION_BY_ID[b.b].name} ${(100 - pa).toFixed(1)}%`}
                className="battle-pin pointer-events-auto"
                style={{ left: x, top: y }}
              >
                <span className="battle-seal" aria-hidden>
                  <svg viewBox="0 0 24 24" width="16" height="16">
                    {/* two swords, crossed: blades, guards, grips, pommels */}
                    <g stroke="#f3e6c6" strokeLinecap="round" fill="none">
                      <path d="M4 4L16 16M20 4L8 16" strokeWidth="1.8" />
                      <path d="M13.5 17.5l4-4M10.5 17.5l-4-4" strokeWidth="2.2" />
                      <path d="M17 17l2.5 2.5M7 17l-2.5 2.5" strokeWidth="2.4" />
                    </g>
                    <circle cx="20.3" cy="20.3" r="1.4" fill="#f3e6c6" />
                    <circle cx="3.7" cy="20.3" r="1.4" fill="#f3e6c6" />
                  </svg>
                </span>
                <span className="battle-bar" aria-hidden>
                  <span style={{ width: `${pa}%`, background: FACTION_BY_ID[b.a].color }} />
                  <span style={{ width: `${100 - pa}%`, background: FACTION_BY_ID[b.b].color }} />
                </span>
                <span className="map-tip" aria-hidden>
                  <span className="block font-display text-[11px] font-semibold uppercase tracking-[0.1em]">{b.name}</span>
                  <span className="block font-book text-[14px]">
                    {FACTION_BY_ID[b.a].name} {pa.toFixed(1)}% · {(100 - pa).toFixed(1)}% {FACTION_BY_ID[b.b].name}
                  </span>
                </span>
              </button>
            );
          })}
          {events.map((e) => (
            <EventMark key={e.id} event={e} at={eventSpot(e, battles)} />
          ))}
          {(props.bounties ?? []).map((b) => (
            <BountyMark key={b.cell} bounty={b} />
          ))}
          {(props.horns ?? []).map((h) => (
            <HornMark key={`${h.faction}-${h.blownAt}`} horn={h} />
          ))}
        </div>
      )}
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none select-none"
        style={{ cursor: props.preview ? "default" : QUILL }}
        aria-label="War map of the five Banners"
        role="img"
      />
      {/* the Art / War cross-fade: a copy of the old picture, fading out (see the data effect) */}
      <canvas ref={fadeRef} aria-hidden className="pointer-events-none absolute inset-0 z-[2] h-full w-full opacity-0" />
      {/* exact numbers, on hover only (desktop) */}
      <div
        ref={tipRef}
        style={{ display: "none" }}
        className="pointer-events-none absolute left-0 top-0 z-20 rounded-md border border-gold/40 bg-charcoal/95 px-2.5 py-1.5 font-book text-[14px] leading-snug text-parchment/85 shadow-xl"
        role="tooltip"
      />
      {!ready && (
        <div className="absolute inset-0 grid place-items-center font-book text-lg italic text-parchment/70">
          Unrolling the map…
        </div>
      )}
    </div>
  );
}

/**
 * Where an event's mark stands: a corner of its zone (half a cell in), the one farthest from any
 * battle's front line, so it never sits on a front.
 */
function eventSpot(e: GameEvent, battles: Battle[]): [number, number] {
  const z = e.zone!;
  const corners: [number, number][] = [
    [(z.x + 0.5) * CELL, (z.y + 0.5) * CELL],
    [(z.x + z.w - 0.5) * CELL, (z.y + 0.5) * CELL],
    [(z.x + 0.5) * CELL, (z.y + z.h - 0.5) * CELL],
    [(z.x + z.w - 0.5) * CELL, (z.y + z.h - 0.5) * CELL],
  ];
  const clear = (p: [number, number]) =>
    Math.min(Infinity, ...battles.flatMap((b) => b.along.map(([x, y]) => Math.hypot(x - p[0], y - p[1]))));
  return corners.reduce((best, p) => (clear(p) > clear(best) ? p : best));
}

/**
 * An event's mark, on its zone: a small wax seal (a skull for the Plague, ×3 for the Tithe).
 * Its name and countdown on hover. Constant size on screen.
 */
/** A King's bounty: a crowned seal in his Banner's colour on his cell, the prize on hover. */
function BountyMark({ bounty: b }: { bounty: Bounty }) {
  const f = FACTION_BY_ID[b.faction];
  const name = `Bounty on the King of ${f.name}`;
  return (
    <span className="event-mark pointer-events-auto" tabIndex={0} style={{ left: ((b.cell % GRID_W) + 0.5) * CELL, top: (Math.floor(b.cell / GRID_W) + 0.5) * CELL }} aria-label={name}>
      <span className="event-seal" style={{ background: f.color, color: "#f3e6c6" }}>♛</span>
      <span className="map-tip" aria-hidden>
        <span className="block font-display text-[11px] font-semibold uppercase tracking-[0.1em]">{name}</span>
        <span className="block whitespace-nowrap font-book text-[14px]">Take it this hour: +{KING_BOUNTY_RENOWN} Renown</span>
      </span>
    </span>
  );
}

/** A war horn: a horn seal in its Banner's colour, beside the cell's centre; who answered on hover. */
function HornMark({ horn: h }: { horn: WarHorn }) {
  const now = useNow(30_000);
  const state = hornState(h, now, HORN_RALLY_MINUTES);
  if (state === "spent") return null;
  const f = FACTION_BY_ID[h.faction];
  const name = `War horn of ${f.name}`;
  const line =
    state === "calling"
      ? `${h.rallied}/${h.needed} answered · ${countdown(h.blownAt + HORN_RALLY_MINUTES * 60_000 - now)} left`
      : h.from! > now
        ? `Answered · ×${HORN_MULTIPLIER} from the next hour`
        : `×${HORN_MULTIPLIER} for ${f.name} · ${countdown(h.until! - now)} left`;
  return (
    <span
      className="event-mark pointer-events-auto"
      tabIndex={0}
      style={{ left: ((h.cell % GRID_W) + 0.85) * CELL, top: (Math.floor(h.cell / GRID_W) + 0.15) * CELL }}
      aria-label={`${name}: ${line}`}
    >
      <span className="event-seal" style={{ background: f.color, opacity: state === "calling" ? 1 : 0.85 }}>
        <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden>
          {/* a curved war horn: the mouthpiece on the left, the bell on the right */}
          <path d="M3 15c3-1 6-2 9-5 2-2 4-4 7-5l2 7c-3 0-5 1-8 3-3 2-6 3-9 3z" fill="#f3e6c6" />
          <path d="M6 14.5l1 3M10 12.5l1.2 3" stroke="#2a1f14" strokeWidth="1" />
        </svg>
      </span>
      <span className="map-tip" aria-hidden>
        <span className="block font-display text-[11px] font-semibold uppercase tracking-[0.1em]">{name}</span>
        <span className="block whitespace-nowrap font-book text-[14px]">{line}</span>
      </span>
    </span>
  );
}

function EventMark({ event: e, at }: { event: GameEvent; at: [number, number] }) {
  const now = useNow(30_000);
  if (e.endsAt <= now) return null;
  const live = e.startsAt <= now;
  const tithe = e.type === "tithe";
  const name = tithe ? "The Tithe · ×3" : e.type === "plague" ? "The Plague" : e.type === "blitz" ? "The Weekend Blitz" : "The Rush";
  return (
    <span className="event-mark pointer-events-auto" tabIndex={0} style={{ left: at[0], top: at[1] }} aria-label={name}>
      <span className={`event-seal ${tithe ? "event-seal-gold" : ""}`}>{tithe ? "×3" : e.type === "plague" ? "☠" : e.type === "blitz" ? "B" : "R"}</span>
      <span className="map-tip" aria-hidden>
        <span className={`block font-display text-[11px] font-semibold uppercase tracking-[0.1em] ${tithe ? "" : "text-blood"}`}>{name}</span>
        <span className="block whitespace-nowrap font-book text-[14px]" suppressHydrationWarning>
          {live ? "ends in" : "comes in"} {countdown((live ? e.endsAt : e.startsAt) - now)}
        </span>
      </span>
    </span>
  );
}
