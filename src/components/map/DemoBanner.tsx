"use client";

import { useEffect, useState } from "react";
import { seasonOneStart } from "@/lib/season";

/** "3d 4h 12m" until the given time (minutes rounded up, never negative). */
function untilText(t: number, now: number): string {
  const m = Math.max(0, Math.ceil((t - now) / 60_000));
  return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h ${m % 60}m`;
}

/**
 * The band over the frozen map (no season running: the demo season's final map, read only).
 * With Season I's start dated in config/game.ts, a countdown to it; otherwise, the plain notice.
 */
export function DemoBanner() {
  const start = seasonOneStart();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const counting = start !== null && now !== null && start > now;
  return (
    <div
      role="status"
      className="relative z-[3] border-y border-gold/50 bg-[linear-gradient(to_bottom,#5a1414,#3d0d0d)] px-4 py-2 text-center font-display text-[13px] tracking-[0.18em] text-[#f3e6c8] shadow-[0_4px_14px_rgba(0,0,0,0.5)] md:text-[15px]"
    >
      {counting ? (
        <>
          The war begins in <span className="text-gold">{untilText(start, now)}</span>
        </>
      ) : (
        <>
          Demo <span className="text-gold/80">—</span> Season I begins at launch
        </>
      )}
      <span className="mt-0.5 block font-book text-[12px] normal-case italic tracking-normal text-parchment/65 md:text-[13px]">
        The demo season&apos;s final map, read only.
      </span>
    </div>
  );
}
