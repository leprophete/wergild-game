"use client";

import { roman } from "@/lib/roman";
import Link from "next/link";
import { FACTIONS, type FactionId } from "@/lib/factions";
import { ConnectButton } from "@/components/wallet/ConnectButton";
import { SiteNav } from "@/components/SiteNav";
import { useNow } from "@/lib/useNow";
import { useEffect, useRef } from "react";
import { onTick } from "@/lib/ticker";

/** Only this span re-renders every second. */
export function Countdown({ endsAt }: { endsAt: number }) {
  const now = useNow(1000);
  // the server and the browser tick a second apart: the text may differ at hydration
  return (
    <span className="text-parchment/90" suppressHydrationWarning>
      {formatRemaining(endsAt - now)}
    </span>
  );
}

function formatRemaining(ms: number) {
  if (ms <= 0) return "The Knell tolls";
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d}d ${p(h)}:${p(m)}:${p(s)}`;
}


export function TopBar({
  seasonNumber,
  seasonName,
  endsAt,
  children,
}: {
  seasonNumber: number;
  seasonName: string;
  endsAt: number;
  /** The miniature banners: they hang inside the header, never over the map. */
  children?: React.ReactNode;
}) {
  return (
    <header className="relative z-30 flex shrink-0 flex-col border-b border-gold/40 bg-charcoal md:h-[160px] md:bg-transparent">
      <div className="pointer-events-none absolute inset-x-0 bottom-[3px] h-px bg-gold/20" />
      <div className="flex h-12 min-w-0 items-center gap-3 px-3 max-md:pr-36 md:pr-48 md:pl-5">
        <Link href="/" className="shrink-0 font-display text-lg font-bold tracking-[0.12em] text-gold md:text-xl">
          $WERGILD
        </Link>
        {/* the site menu, on the map too */}
        <div className="relative z-40 shrink-0">
          <SiteNav compact />
        </div>
        <div className="hidden h-6 w-px shrink-0 bg-gold/30 sm:block" />
        {/* the season, never cut: its name on md+ only (phones keep it on the map's cartouche) */}
        <div className="min-w-0 leading-tight">
          <div className="whitespace-nowrap font-display text-[11px] tracking-[0.2em] text-parchment/90 md:text-xs">
            SEASON {roman(seasonNumber)}
            <span className="hidden md:inline"> · {seasonName.toUpperCase()}</span>
          </div>
          <div className="whitespace-nowrap font-mono text-[11px] text-parchment/60 md:text-xs" suppressHydrationWarning>
            <span className="hidden sm:inline">The Knell in </span>
            <Countdown endsAt={endsAt} />
          </div>
        </div>
      </div>
      <ConnectButton className="absolute right-3 top-2 z-10 md:right-5" />
      {/* banner rail: its own row, under the title */}
      <div className="relative h-[132px] md:h-[112px]">{children}</div>
    </header>
  );
}

/** A small gold crown, above the leading Banner. */
export function Crown() {
  return (
    <svg viewBox="0 0 24 14" className="h-3 w-6 drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)] md:h-[14px] md:w-7" aria-label="First">
      <path
        d="M2 12 L3.5 3.5 L8 8 L12 1.5 L16 8 L20.5 3.5 L22 12 Z"
        fill="#C9A24B"
        stroke="#2A1F14"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <circle cx="3.5" cy="3.2" r="1.3" fill="#E6D8B8" stroke="#2A1F14" strokeWidth="0.6" />
      <circle cx="12" cy="1.4" r="1.3" fill="#E6D8B8" stroke="#2A1F14" strokeWidth="0.6" />
      <circle cx="20.5" cy="3.2" r="1.3" fill="#E6D8B8" stroke="#2A1F14" strokeWidth="0.6" />
    </svg>
  );
}

/**
 * The five banners of the header, ranked by season score (highest on the left), with a
 * crown above the first. Under each: the Banner's name and its points. The player's own
 * Banner has a golden halo.
 */
export function MiniBanners({
  scores,
  myFaction,
  onPick,
  gains,
}: {
  scores: Record<FactionId, number>;
  myFaction: FactionId | null;
  onPick?: (f: FactionId) => void;
  /** the last hourly score: "+N" in ink rises over each Banner that scored */
  gains?: { at: number; by: Partial<Record<FactionId, number>> };
}) {
  // the banners sway on the page's slow clock (15 frames a second, the same frames as the
  // living map), only while the rail is on screen and motion is allowed
  const railRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = railRef.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let ticket: ReturnType<typeof onTick> | null = null;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !ticket)
        ticket = onTick(15, (t) => el.style.setProperty("--sway", `${((t / 6000) * Math.PI * 2) % (Math.PI * 2)}rad`));
      else if (!e.isIntersecting && ticket) {
        ticket.stop();
        ticket = null;
      }
    });
    io.observe(el);
    return () => {
      io.disconnect();
      ticket?.stop();
    };
  }, []);
  const ranked = FACTIONS.map((f, i) => ({ f, i }))
    .sort((a, b) => scores[b.f.id] - scores[a.f.id] || a.i - b.i)
    .map((e) => e.f);
  const leader = ranked[0];
  const leads = scores[leader.id] > 0;
  return (
    <div ref={railRef} className="pointer-events-none absolute left-1/2 top-0 flex -translate-x-1/2 items-start gap-1 pt-1 md:gap-1.5">
      <div className="absolute -inset-x-3 top-[3px] h-[3px] rounded-full bg-gradient-to-r from-transparent via-gold/70 to-transparent" />
      {ranked.map((f, i) => {
        const mine = f.id === myFaction;
        const pts = scores[f.id].toLocaleString("en-US");
        return (
          <button
            key={f.id}
            data-banner={f.id}
            onClick={() => onPick?.(f.id)}
            className="pointer-events-auto group relative flex w-[68px] flex-col items-center md:w-[128px] lg:w-auto lg:px-2"
            title={`#${i + 1} ${f.name} · ${pts} pts`}
            aria-label={`Rank ${i + 1}: ${f.name}, ${pts} points${mine ? " (your Banner)" : ""}`}
          >
            {/* the crown sits inside the rail, never cut by the top of the window */}
            <div className="relative z-10 flex h-3 items-end md:h-[14px]">{i === 0 && leads ? <Crown /> : null}</div>
            {gains?.by[f.id] ? (
              <span
                key={gains.at}
                aria-hidden
                className="score-rise pointer-events-none absolute left-1/2 top-[38%] z-20 font-fell text-[20px] font-bold italic text-[#f0dfae]"
              >
                +{gains.by[f.id]!.toLocaleString("en-US")}
              </span>
            ) : null}
            <div className="banner-sway-js" style={{ "--sway-at": `${(i * 0.9 * Math.PI * 2) / 6}rad` } as React.CSSProperties}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={f.banner}
                alt=""
                draggable={false}
                className={`h-[80px] w-auto md:h-[64px] lg:h-[76px] ${
                  mine
                    ? "drop-shadow-[0_0_6px_rgba(232,196,104,0.95)] [filter:drop-shadow(0_0_6px_rgba(232,196,104,0.95))_drop-shadow(0_0_14px_rgba(201,162,75,0.7))]"
                    : "drop-shadow-[0_4px_6px_rgba(0,0,0,0.6)]"
                }`}
              />
            </div>
            {/* phones and tablets: two lines; from lg: "The Goblins · 18,917 pts" on one line */}
            <div className={`mt-0.5 text-center leading-tight lg:whitespace-nowrap ${mine ? "text-gold" : "text-parchment/85"}`}>
              <span className="block font-display text-[9px] leading-[10px] tracking-[0.04em] md:text-[11px] md:leading-tight lg:inline lg:tracking-[0.05em]">{f.name}</span>
              <span className="hidden text-parchment/45 lg:inline"> · </span>
              <span className="block whitespace-nowrap font-mono text-[10px] text-parchment/75 md:text-[11px] lg:inline">{pts} pts</span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
