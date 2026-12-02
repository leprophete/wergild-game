"use client";

import { TOKENS_PER_SOLDIER } from "@config/game";
import { FACTION_BY_ID, type FactionId } from "@/lib/factions";
import { standingOf } from "@/lib/game/ranks";
import { cellLabel } from "@/lib/map/layout";
import { WORLD_H, WORLD_W } from "@/lib/map/render";
import { playerForce, rankedForces, type CellState, type PlayerState } from "@/lib/map/state";
import { roman } from "@/lib/roman";
import { ShareImageDialog, loadImage } from "./CaptureDialog";
import { IMAGE, maskOf } from "./Champion";
import type { MapApi } from "./MapCanvas";

/** The War Report: one player's war, 16:9, to post on X. */
const W = 1200;
const H = 675;
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const short = (w: string) => (w.length > 12 ? `${w.slice(0, 4)}…${w.slice(-4)}` : w);

export interface ReportData {
  player: PlayerState;
  /** cells my Banner holds where I stand */
  cellsHeld: number;
  season: { number: number; name: string };
}

/** Cells my Banner holds where I have soldiers. */
export const cellsHeldBy = (cells: CellState[], faction: FactionId) => cells.filter((c) => c.mine > 0 && c.owner === faction).length;

/**
 * The demo map has no history: its "finest prize" is my strongest held cell, taken from the
 * strongest other Banner there (only to preview the report).
 */
export function demoBestTake(cells: CellState[], faction: FactionId, now: number): PlayerState["bestTake"] {
  let best: CellState | null = null;
  for (const c of cells) {
    if (c.mine <= 0 || c.owner !== faction) continue;
    if (!rankedForces(c).some((e) => e.faction !== faction)) continue;
    if (!best || c.mine > best.mine) best = c;
  }
  if (!best) return null;
  const from = rankedForces(best).find((e) => e.faction !== faction)!.faction;
  return { cell: best.id, from, at: now - 3 * 3_600_000 };
}

function setSpacing(ctx: CanvasRenderingContext2D, px: number) {
  if ("letterSpacing" in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${px}px`;
}

/** The figure in a box, contained and standing on its bottom edge; the Banner's parts tinted. */
async function drawChampion(ctx: CanvasRenderingContext2D, src: string, color: string, box: { x: number; y: number; w: number; h: number }, alpha: number) {
  const [img, mask] = await Promise.all([loadImage(src), loadImage(maskOf(src))]);
  if (!img) return;
  const k = Math.min(box.w / img.naturalWidth, box.h / img.naturalHeight);
  const w = img.naturalWidth * k;
  const h = img.naturalHeight * k;
  const x = box.x + (box.w - w) / 2;
  const y = box.y + box.h - h;
  // the figure and its tint are composed apart, then laid on the report at once
  const fig = document.createElement("canvas");
  fig.width = Math.ceil(w);
  fig.height = Math.ceil(h);
  const f = fig.getContext("2d")!;
  f.drawImage(img, 0, 0, w, h);
  if (mask) {
    const tint = document.createElement("canvas");
    tint.width = fig.width;
    tint.height = fig.height;
    const t = tint.getContext("2d")!;
    t.drawImage(mask, 0, 0, w, h);
    t.globalCompositeOperation = "source-in";
    t.fillStyle = color;
    t.fillRect(0, 0, tint.width, tint.height);
    f.globalCompositeOperation = "multiply";
    f.drawImage(tint, 0, 0);
    // multiply also fills the transparent pixels: keep only the figure's own shape
    f.globalCompositeOperation = "destination-in";
    f.drawImage(img, 0, 0, w, h);
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(fig, x, y);
  ctx.restore();
}

export async function renderWarReport(api: MapApi | null, d: ReportData): Promise<HTMLCanvasElement | null> {
  const { player, cellsHeld, season } = d;
  const f = FACTION_BY_ID[player.faction];
  const tokens = player.tokens ?? player.soldiers * TOKENS_PER_SOLDIER;
  const { rank } = standingOf(tokens, !!player.king);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const css = getComputedStyle(document.documentElement);
  const cinzel = css.getPropertyValue("--nf-cinzel").trim() || "serif";
  const book = css.getPropertyValue("--nf-book").trim() || "serif";
  await document.fonts.ready;

  ctx.fillStyle = "#141210";
  ctx.fillRect(0, 0, W, H);

  // the war map behind, faint, the right half
  if (api) {
    const s = H / WORLD_H;
    ctx.save();
    ctx.globalAlpha = 0.2;
    ctx.translate(W - WORLD_W * s + 120, 0);
    ctx.scale(s, s);
    api.drawWorld(ctx, s);
    ctx.restore();
    const fade = ctx.createLinearGradient(0, 0, W, 0);
    fade.addColorStop(0, "#141210");
    fade.addColorStop(0.42, "rgba(20,18,16,0.92)");
    fade.addColorStop(1, "rgba(20,18,16,0.35)");
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, W, H);
  }

  // the gold frame
  ctx.strokeStyle = "#C9A24B";
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, W - 36, H - 36);
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1;
  ctx.strokeRect(24, 24, W - 48, H - 48);
  ctx.globalAlpha = 1;

  // left: the arch in the Banner's colour, and the Champion before it
  const arch = { x: 70, y: 70, w: 340, h: 540 };
  ctx.save();
  ctx.translate(arch.x, arch.y);
  ctx.scale(arch.w / 100, arch.h / 120);
  ctx.beginPath();
  ctx.moveTo(4, 120);
  ctx.lineTo(4, 46);
  ctx.quadraticCurveTo(4, 4, 50, 2);
  ctx.quadraticCurveTo(96, 4, 96, 46);
  ctx.lineTo(96, 120);
  ctx.closePath();
  ctx.globalAlpha = 0.3;
  ctx.fillStyle = f.color;
  ctx.fill();
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = "#C9A24B";
  ctx.lineWidth = 0.4;
  ctx.stroke();
  ctx.restore();
  const shown = rank?.id ?? "serf";
  await drawChampion(ctx, IMAGE[shown], f.color, { x: arch.x - 20, y: arch.y + 20, w: arch.w + 40, h: arch.h - 30 }, rank ? 1 : 0.4);
  // the shadow under the feet
  const sh = ctx.createRadialGradient(arch.x + arch.w / 2, arch.y + arch.h - 8, 2, arch.x + arch.w / 2, arch.y + arch.h - 8, 130);
  sh.addColorStop(0, "rgba(201,162,75,0.28)");
  sh.addColorStop(1, "rgba(201,162,75,0)");
  ctx.fillStyle = sh;
  ctx.fillRect(arch.x - 40, arch.y + arch.h - 40, arch.w + 80, 60);

  // right: the report
  const X = 470;
  const R = W - 70;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = "#C9A24B";
  ctx.font = `700 40px ${cinzel}`;
  setSpacing(ctx, 5);
  ctx.fillText("$WERGILD", X, 104);
  setSpacing(ctx, 4);
  ctx.font = `600 16px ${cinzel}`;
  ctx.fillStyle = "rgba(230,216,184,0.8)";
  ctx.fillText(`WAR REPORT · SEASON ${roman(season.number)}`, X + 2, 134);

  // the Banner
  const crest = await loadImage(f.crest);
  let y = 180;
  if (crest) {
    const h = 64;
    const w = (crest.naturalWidth / crest.naturalHeight) * h;
    ctx.drawImage(crest, X, y, w, h);
  }
  setSpacing(ctx, 3);
  ctx.font = `600 26px ${cinzel}`;
  ctx.fillStyle = "#E6D8B8";
  ctx.fillText(f.name.toUpperCase(), X + 78, y + 32);
  setSpacing(ctx, 0);
  ctx.font = `italic 18px ${book}`;
  ctx.fillStyle = "rgba(230,216,184,0.6)";
  ctx.fillText(`“${f.motto}” · ${short(player.wallet)}`, X + 78, y + 58);

  // the rank
  y = 318;
  setSpacing(ctx, 8);
  ctx.font = `700 54px ${cinzel}`;
  ctx.fillStyle = "#C9A24B";
  ctx.fillText((rank ? rank.name : "Unranked").toUpperCase(), X, y);
  setSpacing(ctx, 0);
  ctx.font = `italic 20px ${book}`;
  ctx.fillStyle = "rgba(230,216,184,0.75)";
  ctx.fillText(rank?.id === "king" ? `The largest holder of ${f.name}` : `Sworn to ${f.name}`, X + 2, y + 32);

  // the ledger
  const take = player.bestTake;
  const rows: [string, string][] = [
    ["FORCE", fmt(playerForce(player))],
    ["CELLS HELD", fmt(cellsHeld)],
    ["RENOWN", fmt(player.renown ?? 0)],
    ["FINEST PRIZE", take ? `${cellLabel(take.cell)}, taken from ${FACTION_BY_ID[take.from].name}` : "None this week"],
  ];
  y = 410;
  for (const [label, value] of rows) {
    ctx.strokeStyle = "rgba(201,162,75,0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(X, y - 30);
    ctx.lineTo(R, y - 30);
    ctx.stroke();
    setSpacing(ctx, 3);
    ctx.textAlign = "left";
    ctx.font = `600 15px ${cinzel}`;
    ctx.fillStyle = "rgba(230,216,184,0.65)";
    ctx.fillText(label, X, y);
    setSpacing(ctx, 0);
    ctx.textAlign = "right";
    ctx.font = `500 ${value.length > 26 ? 20 : 24}px ${book}`;
    ctx.fillStyle = "#E6D8B8";
    ctx.fillText(value, R, y);
    y += 46;
  }
  ctx.strokeStyle = "rgba(201,162,75,0.35)";
  ctx.beginPath();
  ctx.moveTo(X, y - 30);
  ctx.lineTo(R, y - 30);
  ctx.stroke();

  // footer
  ctx.textAlign = "left";
  ctx.font = `italic 19px ${book}`;
  ctx.fillStyle = "rgba(230,216,184,0.7)";
  ctx.fillText("“Every token has a price in blood.”", X, H - 50);
  ctx.textAlign = "right";
  ctx.font = `500 17px ${book}`;
  ctx.fillStyle = "#C9A24B";
  ctx.fillText(location.host, R, H - 50);
  return canvas;
}

export function WarReportDialog({ api, data, onClose }: { api: MapApi | null; data: ReportData; onClose: () => void }) {
  const f = FACTION_BY_ID[data.player.faction];
  const tokens = data.player.tokens ?? data.player.soldiers * TOKENS_PER_SOLDIER;
  const { rank } = standingOf(tokens, !!data.player.king);
  const who = rank ? (rank.id === "king" ? `the King of ${f.name}` : `a ${rank.name} of ${f.name}`) : `a recruit of ${f.name}`;
  const text = `I fight as ${who}: ${fmt(data.cellsHeld)} cells held, ${fmt(data.player.renown ?? 0)} Renown in Season ${roman(data.season.number)} of $WERGILD. Every token has a price in blood.`;
  return (
    <ShareImageDialog
      title="WAR REPORT"
      render={() => renderWarReport(api, data)}
      text={text}
      filename={`wergild-war-report-s${data.season.number}.png`}
      alt="My War Report, ready to share"
      busy="The herald is writing your report…"
      failed="The report could not be written."
      onClose={onClose}
    />
  );
}
