"use client";

import { useEffect, useRef, useState } from "react";
import { shownForce, isVeiled } from "@/lib/map/veil";
import { FACTION_BY_ID, type FactionId } from "@/lib/factions";
import type { Battle } from "@/lib/map/battles";
import type { CellState } from "@/lib/map/state";
import { Divider } from "@/components/Ornaments";

const fmt = (n: number) => n.toLocaleString("en-US");
const signed = (n: number) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : "±0");

type Holders = Partial<Record<FactionId, { wallet: string; force: number }[]>>;

/** Demo map: invented holders, the Banner's force split among three made-up wallets. */
function demoHolders(b: Battle): Holders {
  const split = (f: FactionId, total: number) => {
    const seed = b.id * 7 + f.length;
    const parts = [0.46, 0.27, 0.14].map((k, i) => Math.round(total * (k + ((seed + i * 13) % 7) / 100)));
    const tag = (i: number) => `${f.slice(0, 2).toUpperCase()}${(seed * (i + 3)) % 97}…${(seed + i * 31) % 900 + 100}`;
    return parts.map((force, i) => ({ wallet: tag(i), force }));
  };
  return { [b.a]: split(b.a, b.forceA), [b.b]: split(b.b, b.forceB) };
}

/**
 * A battle, opened from its marker on the map: the two Banners, their soldiers on its cells, the
 * change over the last hour, each side's three largest holders, and its chronicle (to come).
 * `before` = the cells as they stood about an hour ago (or when the page opened, if later).
 */
export function BattlePanel({
  battle: b,
  before,
  live,
  onClose,
}: {
  battle: Battle;
  before: { cells: CellState[]; at: number } | null;
  live: boolean;
  onClose: () => void;
}) {
  const [holders, setHolders] = useState<Holders | null>(null);
  // opened under the army ledger: bring it into view
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [b.id]);
  const key = b.cells.join(",");
  useEffect(() => {
    if (!live) return setHolders(demoHolders(b));
    let alive = true;
    setHolders(null);
    fetch(`/api/battle?cells=${key}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { top: {} }))
      .then((d: { top: Holders }) => alive && setHolders(d.top))
      .catch(() => alive && setHolders({}));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, live]);

  const sumBefore = (f: FactionId) => (before ? b.cells.reduce((s, id) => s + (before.cells[id]?.forces[f] ?? 0), 0) : null);
  const mins = before ? Math.round((Date.now() - before.at) / 60_000) : 0;
  const since = !before ? null : mins >= 58 ? "last hour" : mins < 1 ? "just now" : `last ${mins} min`;
  const pa = Math.round((b.forceA / (b.forceA + b.forceB || 1)) * 1000) / 10;

  return (
    <section ref={ref} data-cell-panel>
      <Divider />
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="ledger-label">Battle · {b.cells.length} {b.cells.length > 1 ? "cells" : "cell"}</div>
          <h3 className="font-display text-lg font-semibold leading-tight tracking-[0.05em] text-parchment">{b.name}</h3>
        </div>
        <button onClick={onClose} className="px-2 py-1 text-parchment/60 hover:text-blood" aria-label="Close">
          ✕
        </button>
      </div>

      {/* the tug of war */}
      <div className="mt-3 flex h-3 overflow-hidden border border-ink/50">
        <span style={{ width: `${pa}%`, background: FACTION_BY_ID[b.a].color }} />
        <span style={{ width: `${100 - pa}%`, background: FACTION_BY_ID[b.b].color }} />
      </div>
      <div className="mt-0.5 flex justify-between font-book text-[14px] text-parchment/80">
        <span>{pa.toFixed(1)}%</span>
        <span>{(100 - pa).toFixed(1)}%</span>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        {([
          [b.a, b.forceA],
          [b.b, b.forceB],
        ] as const).map(([f, force]) => {
          const fa = FACTION_BY_ID[f];
          const was = sumBefore(f);
          const list = holders?.[f] ?? [];
          return (
            <div key={f} className="min-w-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={fa.banner} alt="" className="mx-auto h-16 w-auto drop-shadow-[0_3px_4px_rgba(0,0,0,0.5)]" />
              <div className="mt-1 text-center font-display text-[12px] tracking-[0.08em] text-parchment">{fa.name}</div>
              <div className="mt-1 text-center font-book text-[20px] font-semibold text-parchment">{shownForce(f, force)}</div>
              <div className="text-center font-book text-[13px] italic text-parchment/60">soldiers</div>
              {was !== null && !isVeiled(f) && (
                <div className={`text-center font-book text-[14px] ${force - was > 0 ? "text-[#4f7d3a]" : force - was < 0 ? "text-blood" : "text-parchment/60"}`}>
                  {signed(force - was)} <span className="text-[12px] italic text-parchment/55">· {since}</span>
                </div>
              )}
              <div className="ledger-label mt-2">Top holders</div>
              {holders === null ? (
                <p className="font-book text-[14px] italic text-parchment/55">Reading the muster rolls…</p>
              ) : list.length === 0 ? (
                <p className="font-book text-[14px] italic text-parchment/55">No one named.</p>
              ) : (
                <ol className="font-book text-[14px]">
                  {list.map((h, i) => (
                    <li key={h.wallet} className="flex justify-between gap-1 border-b border-ink/15 py-0.5">
                      <span className="truncate text-parchment/75">
                        {i + 1}. {h.wallet}
                      </span>
                      <span className="text-parchment">{shownForce(f, h.force)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          );
        })}
      </div>

      {/* reserved: the battle's own chronicle (moves, turns of fortune), to come */}
      <div className="ledger-label mt-4">Chronicle</div>
      <p className="mt-1 border border-dashed border-ink/30 px-3 py-2 font-book text-[14px] italic text-parchment/55">
        The scribes are still writing this battle.
      </p>
    </section>
  );
}
