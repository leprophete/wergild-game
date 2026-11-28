"use client";

import { useEffect, useState } from "react";
import { FACTION_BY_ID, FACTION_IDS, type FactionId } from "@/lib/factions";
import { STATIC_CELLS } from "@/lib/map/layout";
import type { CellState } from "@/lib/map/state";
import type { ShownSeason } from "@/lib/season";

/**
 * The live strip above the map: "⚔ 1,284,000 soldiers on the field · Last battle 3 min ago ·
 * The Wretches hold 31% of the land". Only real data from Supabase (GET /api/map), nothing padded:
 *  - soldiers on the field = all the force deployed on the map (deployments hold effective force,
 *    rule 2, diminishing above the threshold), base camps included;
 *  - last battle = the latest cells.captured_at (a Banner's cell taken or lost); left out if none;
 *  - the Banner holding the most land (cells that can be held: water excluded).
 * Before launch (src/lib/season.ts), no live season, or no force deployed yet: no news at all (the
 * header already says the war opens soon); the sentence is kept for screen readers only.
 * Data arrives with the map's realtime subscription; the "… ago" is re-read every 30 s, paused
 * while the tab is hidden.
 */
const LAND = STATIC_CELLS.filter((c) => c.kind !== "blocked").map((c) => c.id);

export interface WarStripData {
  cells: CellState[];
  lastBattleAt: number | null;
}

export function warFigures(d: WarStripData) {
  let force = 0;
  for (const c of d.cells) for (const f of FACTION_IDS) force += c.forces[f] ?? 0;
  const held: Partial<Record<FactionId, number>> = {};
  for (const id of LAND) {
    const o = d.cells[id]?.owner;
    if (o) held[o] = (held[o] ?? 0) + 1;
  }
  let leader: { faction: FactionId; pct: number } | null = null;
  for (const f of FACTION_IDS) {
    const n = held[f] ?? 0;
    if (n > 0 && (!leader || n > (held[leader.faction] ?? 0))) leader = { faction: f, pct: (n / LAND.length) * 100 };
  }
  return { force, leader };
}

function ago(ms: number) {
  const m = Math.floor(ms / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d > 1 ? "s" : ""} ago`;
}

/** Re-renders every 30 s while the tab is visible. */
function useClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let id: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      setNow(Date.now());
      id ??= setInterval(() => setNow(Date.now()), 30_000);
    };
    const stop = () => {
      if (id) clearInterval(id);
      id = null;
    };
    const onVis = () => (document.hidden ? stop() : start());
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);
  return now;
}

export default function WarStrip({ season, data }: { season: ShownSeason | null; data: WarStripData | null }) {
  const now = useClock();
  const fig = data && season?.open ? warFigures(data) : null;
  const begun = !!fig && fig.force > 0;
  if (!begun) return null;
  return (
    // no band (no rule, no fill): a quiet row over the leather, above the map
    <div className="relative z-[2] flex h-8 shrink-0 items-center gap-4 px-3 font-book text-[15px] text-parchment/80">
      <p role="status" aria-live="off" className="min-w-0 flex-1 truncate text-center">
        {(
          <>
            <span className="text-gold" aria-hidden>
              ⚔{" "}
            </span>
            <b className="font-normal text-parchment">{fig.force.toLocaleString("en-US")}</b> soldiers on the field
            {data!.lastBattleAt !== null && (
              <>
                <Sep />
                Last battle <span suppressHydrationWarning>{ago(Math.max(0, now - data!.lastBattleAt))}</span>
              </>
            )}
            {fig.leader && (
              <>
                <Sep />
                <span
                  aria-hidden
                  className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle"
                  style={{ background: FACTION_BY_ID[fig.leader.faction].color }}
                />
                {FACTION_BY_ID[fig.leader.faction].name} hold {Math.round(fig.leader.pct)}% of the land
              </>
            )}
          </>
        )}
      </p>
    </div>
  );
}

const Sep = () => (
  <span className="mx-2 text-gold/60" aria-hidden>
    ·
  </span>
);
