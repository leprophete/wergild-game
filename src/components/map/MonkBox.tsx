"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CHRONICLE_MAP_LINES } from "@config/game";

type Line = { hour: number; text: string };

/** The knell's hour, "15:00 UTC" (the scored hour ends then). */
export const knellLabel = (hour: number) => `${new Date(hour + 3_600_000).toISOString().slice(11, 16)} UTC`;

/**
 * Under the map: the Monk's three latest lines (one per knell, from real data only), a small
 * parchment leaf. The full page: /chronicle. Live war only; refreshed every 5 minutes.
 */
export function MonkBox({ live }: { live: boolean }) {
  const [lines, setLines] = useState<Line[] | null>(null);
  useEffect(() => {
    if (!live) return;
    let off = false;
    const load = () =>
      fetch(`/api/chronicle?limit=${CHRONICLE_MAP_LINES}`)
        .then((r) => (r.ok ? r.json() : { lines: [] }))
        .then((d: { lines: Line[] }) => !off && setLines(d.lines))
        .catch(() => {});
    load();
    const id = setInterval(load, 300_000);
    return () => {
      off = true;
      clearInterval(id);
    };
  }, [live]);
  if (!live) return null;

  return (
    <section aria-labelledby="monk" className="parchment-leaf mx-auto max-w-[900px] rounded-[2px] border border-[#8a6b3a]/60 bg-[#E6D8B8] px-5 py-4 text-[#2A1F14] shadow-[0_6px_18px_rgba(0,0,0,0.45),inset_0_0_30px_rgba(120,85,40,0.25)]">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="monk" className="font-display text-xs font-semibold tracking-[0.22em] text-[#8E1B1B]">
          THE MONK&apos;S CHRONICLE
        </h2>
        <Link href="/chronicle" className="font-book text-[14px] italic text-[#5a3d1c] underline-offset-4 hover:underline">
          The whole chronicle →
        </Link>
      </div>
      {lines === null ? null : lines.length === 0 ? (
        <p className="mt-2 font-book text-[15px] italic text-[#2A1F14]/70">The Monk has written nothing yet: the first knell will fill this leaf.</p>
      ) : (
        <ol className="mt-2 space-y-1.5">
          {lines.map((l) => (
            <li key={l.hour} className="font-book text-[15px] leading-snug">
              <span className="mr-2 font-display text-[11px] tracking-[0.12em] text-[#8E1B1B]">{knellLabel(l.hour)}</span>
              {l.text}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
