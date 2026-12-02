"use client";

import { useEffect, useRef, useState } from "react";
import { FACTIONS, FACTION_BY_ID, type FactionId } from "@/lib/factions";
import { GRID_W } from "@config/game";
import { PLACE_NAMES } from "@/lib/map/render";
import { roman } from "@/lib/roman";
import type { GameEvent } from "@/lib/map/state";

/** A cell won by a Banner, seen live by this page. */
export interface Capture {
  at: number;
  faction: FactionId;
  cell: number;
  /** who held it before, when known (the replay starts from it) */
  from?: FactionId | null;
}

export interface ChronicleEntry {
  id: string;
  at: number;
  text: string;
}

/** Names of the land (not the waters), to say where a cell lies. */
const LAND = PLACE_NAMES.filter((p) => !/River|Weir|Reach|Deep|Sound/.test(p.text));
export function placeOf(x: number, y: number) {
  let best = LAND[0];
  let d = Infinity;
  for (const p of LAND) {
    const dd = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (dd < d) {
      d = dd;
      best = p;
    }
  }
  return best.text;
}
const placeOfCell = (cell: number) => placeOf((cell % GRID_W) + 0.5, Math.floor(cell / GRID_W) + 0.5);

const EVENT_NAME: Record<GameEvent["type"], string> = { tithe: "The Tithe", plague: "The Plague", rush: "The Rush", blitz: "The Weekend Blitz" };

/**
 * The last 8 things that happened on the map, newest first: cells taken (seen live by this
 * page), hours scored (score_ticks, from GET /api/map), and the season's events and start.
 */
export function buildChronicle({
  captures,
  hours,
  events,
  season,
  now,
}: {
  captures: Capture[];
  hours: [number, number[]][];
  events: GameEvent[];
  /** the shown season (src/lib/season.ts): before launch the war has not begun, so no "began" line */
  season: { number: number; startsAt: number; open: boolean };
  now: number;
}): ChronicleEntry[] {
  const out: ChronicleEntry[] = [];
  for (const c of captures)
    out.push({ id: `c${c.at}-${c.cell}`, at: c.at, text: `${FACTION_BY_ID[c.faction].name} seized ${placeOfCell(c.cell)}` });
  // the scored hours: a run of identical hours is one line ("3 hours tolled"), four lines at most,
  // so room is left for the captures and the season's events
  const runs: { at: number; n: number; pts: number[] }[] = [];
  for (const [at, pts] of hours) {
    const last = runs[runs.length - 1];
    if (last && last.pts.join() === pts.join()) last.n++;
    else runs.push({ at, n: 1, pts });
  }
  for (const { at, n, pts } of runs.slice(0, 4)) {
    const ranked = FACTIONS.map((f, i) => ({ f, p: pts[i] ?? 0 }))
      .filter((r) => r.p > 0)
      .sort((a, b) => b.p - a.p);
    if (!ranked.length) continue;
    const top = ranked
      .slice(0, 2)
      .map((r) => `${r.f.name} +${r.p.toLocaleString("en-US")}`)
      .join(", ");
    // (written just after the hour it scores)
    out.push({
      id: `h${at}-${n}`,
      at: at + 3_600_000,
      text: n > 1 ? `${n} hours tolled alike · ${top} each hour` : `The hour tolled · ${top}`,
    });
  }
  for (const e of events) {
    const where = e.zone ? ` over ${placeOf(e.zone.x + e.zone.w / 2, e.zone.y + e.zone.h / 2)}` : "";
    if (e.announcedAt <= now) out.push({ id: `a${e.id}`, at: e.announcedAt, text: `${EVENT_NAME[e.type]} was announced${where}` });
    if (e.startsAt <= now) out.push({ id: `s${e.id}`, at: e.startsAt, text: `${EVENT_NAME[e.type]} began${where}` });
  }
  if (season.open && season.startsAt <= now) out.push({ id: `season${season.number}`, at: season.startsAt, text: season.number > 0 ? `The war of Season ${roman(season.number)} began` : "The war of the Proving Grounds began" });
  return out
    .filter((e) => e.at <= now + 60_000)
    .sort((a, b) => b.at - a.at)
    .slice(0, 8);
}

const hhmm = (ms: number) => {
  const d = new Date(ms);
  const t = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return Date.now() - ms > 20 * 3_600_000 ? `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ${t}` : t;
};

/** One line; a new one is written letter by letter with the quill (instantly with reduced motion). */
function ChronicleLine({ entry, write }: { entry: ChronicleEntry; write: boolean }) {
  const full = entry.text;
  // decided once, when the line first appears: a later render never cuts the writing short
  const [writing] = useState(write);
  const len = useRef(full.length);
  len.current = full.length;
  const [n, setN] = useState(write ? 0 : Infinity);
  useEffect(() => {
    if (!writing) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setN(Infinity);
      return;
    }
    let i = 0;
    const timer = setInterval(() => {
      i += 1;
      setN(i);
      if (i >= len.current) clearInterval(timer);
    }, 34);
    return () => clearInterval(timer);
  }, [writing]);
  const time = hhmm(entry.at);
  return (
    <li className="leading-snug" aria-label={`${time} — ${full}`}>
      <span aria-hidden className="mr-1 font-book text-[14px] text-gold/80">
        {time}
      </span>
      <span aria-hidden className={`font-book text-[16px] text-parchment/90 ${n < full.length ? "chronicle-caret" : ""}`}>
        — {full.slice(0, n)}
      </span>
    </li>
  );
}

/** The Chronicle, in the side panel under the Homeland. */
export function Chronicle({ entries }: { entries: ChronicleEntry[] }) {
  // the lines present at arrival are already written; only the ones that come later are inked
  const known = useRef<Set<string> | null>(null);
  if (known.current === null) known.current = new Set(entries.map((e) => e.id));
  const fresh = entries.filter((e) => !known.current!.has(e.id)).map((e) => e.id);
  useEffect(() => {
    for (const id of fresh) known.current!.add(id);
  });
  return (
    <section className="mt-6">
      <h3 className="font-display text-[13px] font-semibold tracking-[0.2em] text-gold">THE CHRONICLE</h3>
      {entries.length ? (
        <ul className="mt-3 space-y-1.5" aria-live="polite">
          {entries.map((e) => (
            <ChronicleLine key={e.id} entry={e} write={fresh.includes(e.id)} />
          ))}
        </ul>
      ) : (
        <p className="mt-3 font-book text-[16px] italic text-parchment/70">The scribes wait for the first blow.</p>
      )}
    </section>
  );
}
