"use client";

import { roman } from "@/lib/roman";
import { isLaunched, seasonOneStart, type ShownSeason } from "@/lib/season";
import Link from "next/link";
import { FACTIONS, type FactionId } from "@/lib/factions";
import { ConnectButton } from "@/components/wallet/ConnectButton";
import { SiteNav } from "@/components/SiteNav";
import { useNow } from "@/lib/useNow";
import { useEffect, useLayoutEffect, useRef } from "react";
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

/**
 * The season clock everywhere (header, home, Chronicles): the knell while the war is open;
 * before launch, "Season I begins at launch" (config SEASON_ONE_STARTS_AT empty) or the time
 * left before Season I. `size` styles the leading label only.
 */
export function SeasonClock({ season, label = "", labelClass = "" }: { season: { open: boolean; endsAt: number } | null; label?: string; labelClass?: string }) {
  const now = useNow(1000);
  const start = seasonOneStart();
  if (season?.open && isLaunched(now))
    return (
      <>
        {label && <span className={labelClass}>THE KNELL IN </span>}
        <Countdown endsAt={season.endsAt} />
      </>
    );
  if (start !== null && start > now)
    return (
      <>
        {label && <span className={labelClass}>SEASON I IN </span>}
        <Countdown endsAt={start} />
      </>
    );
  return <span className="italic">Season I begins at launch</span>;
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


export function TopBar({ season }: { season: ShownSeason }) {
  return (
    <header className="relative z-30 flex h-12 shrink-0 items-center border-b border-gold/25 bg-charcoal/70">
      <div className="flex h-12 min-w-0 flex-1 items-center gap-3 px-3 max-md:pr-36 md:pr-48 md:pl-6">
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
            SEASON {roman(season.number)}
            <span className="hidden md:inline"> · {season.name.toUpperCase()}</span>
          </div>
          <div className="whitespace-nowrap font-book text-[11px] text-parchment/60 md:text-xs" suppressHydrationWarning>
            <SeasonClock season={season} label="short" labelClass="hidden sm:inline" />
          </div>
        </div>
      </div>
      <ConnectButton className="absolute right-3 top-2 z-10 md:right-6" />
    </header>
  );
}

/** A small gold crown, above the leading Banner. */
export function Crown({ className = "h-3 w-6 md:h-[14px] md:w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 14" className={`drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)] ${className}`} aria-label="First">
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

/** Each Banner sways at its own pace (s), whatever its rank: a reorder never makes it jump. */
const SWAY_PERIOD = [5.2, 4.4, 5.8, 4.8, 6];

/**
 * The banner bar (116 px), its own row under the header, and the season's ranking: the five
 * banners ranked by season score (highest on the left), each under its rank (I to V), the crown
 * and a soft golden glow over the first. Under each, its name, then "pts · +x/h" (last hour's
 * gain). Phones: a row that scrolls sideways. The player's own Banner glows in its colour (--faction-accent).
 * They sway gently (±1.5° around the top, 4–6 s each, on the page's slow clock), and when the
 * ranking changes they slide to their new places (600 ms).
 */
export function MiniBanners({
  scores,
  myFaction,
  onPick,
  gains,
  lastHour,
  open = null,
}: {
  scores: Record<FactionId, number>;
  /** rule 12: the Banners playing this season (null: all five); the sealed ones are not shown */
  open?: FactionId[] | null;
  /** points scored at the last full hour, per Banner */
  lastHour?: Partial<Record<FactionId, number>>;
  myFaction: FactionId | null;
  onPick?: (f: FactionId) => void;
  /** the last hourly score: "+N" in ink rises over each Banner that scored */
  gains?: { at: number; by: Partial<Record<FactionId, number>> };
}) {
  // the sway runs on the page's slow clock (15 frames a second, the same frames as the living
  // map), only while the bar is on screen and motion is allowed
  const railRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = railRef.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let ticket: ReturnType<typeof onTick> | null = null;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !ticket) ticket = onTick(15, (t) => el.style.setProperty("--t", ((t / 1000) % 1980).toFixed(3)));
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
    .filter((e) => !open || open.includes(e.f.id))
    .sort((a, b) => scores[b.f.id] - scores[a.f.id] || a.i - b.i)
    .map((e) => e.f);
  const leader = ranked[0];
  const leads = scores[leader.id] > 0;

  // the ranking changed: each banner slides from where it was to its new place (FLIP)
  const btns = useRef(new Map<FactionId, HTMLButtonElement>());
  const lastX = useRef(new Map<FactionId, number>());
  const order = ranked.map((f) => f.id).join(",");
  useLayoutEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const [id, el] of btns.current) {
      const x = el.offsetLeft;
      const before = lastX.current.get(id);
      lastX.current.set(id, x);
      if (before === undefined || before === x || still) continue;
      el.style.transition = "none";
      el.style.transform = `translateX(${before - x}px)`;
      void el.offsetWidth;
      el.style.transition = "transform 600ms cubic-bezier(0.45, 0, 0.2, 1)";
      el.style.transform = "";
    }
  }, [order]);
  // a resize moves them without a reorder: remember the new places, no slide
  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      for (const [id, b] of btns.current) lastX.current.set(id, b.offsetLeft);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={railRef} className="relative mx-auto flex h-full w-fit items-start justify-center gap-1 px-2 pt-1 md:gap-6">
      {/* the rod the banners hang from */}
      <div className="absolute -inset-x-6 top-[17px] h-[2px] rounded-full bg-gradient-to-r from-transparent via-gold/70 to-transparent" />
      {ranked.map((f, i) => {
        const mine = f.id === myFaction;
        const first = i === 0 && leads;
        const pts = scores[f.id].toLocaleString("en-US");
        const gain = (lastHour?.[f.id] ?? 0).toLocaleString("en-US");
        const k = FACTIONS.indexOf(f);
        return (
          <button
            key={f.id}
            ref={(el) => {
              if (el) btns.current.set(f.id, el);
              else btns.current.delete(f.id);
            }}
            data-banner={f.id}
            onClick={() => onPick?.(f.id)}
            className="group relative flex w-[118px] shrink-0 flex-col items-center md:w-[160px]"
            aria-label={`Rank ${i + 1}: ${f.name}, ${pts} points, +${gain} last hour${mine ? " (your Banner)" : ""}`}
          >
            {/* the leader: a soft golden glow under the crown (static: no cost) */}
            {first && (
              <div
                aria-hidden
                className="pointer-events-none absolute left-1/2 top-0 h-20 w-28 -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(240,206,120,0.38),rgba(201,162,75,0.12)_55%,transparent)]"
              />
            )}
            {/* the rank, on the rod, and the leader's crown beside it: never cut */}
            <div className="relative z-10 -mb-0.5 flex h-[14px] items-center gap-1">
              <span className="rounded-[2px] bg-charcoal px-1 font-display text-[11px] font-semibold leading-none tracking-[0.08em] text-gold">
                {roman(i + 1)}
              </span>
              {first ? <Crown className="h-[11px] w-[22px]" /> : null}
            </div>
            {gains?.by[f.id] ? (
              <span
                key={gains.at}
                aria-hidden
                className="score-rise pointer-events-none absolute left-1/2 top-[30%] z-20 font-book text-[20px] font-bold italic text-[#f0dfae]"
              >
                +{gains.by[f.id]!.toLocaleString("en-US")}
              </span>
            ) : null}
            <div
              className="banner-sway-js relative"
              style={{ "--period": SWAY_PERIOD[k], "--sway-at": `${k * 1.3}rad` } as React.CSSProperties}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={f.banner}
                alt=""
                draggable={false}
                className={`h-[62px] w-auto md:h-[100px] ${
                  mine
                    ? "[filter:drop-shadow(0_0_5px_var(--faction-accent))_drop-shadow(0_0_12px_var(--faction-accent))]"
                    : "drop-shadow-[0_4px_6px_rgba(0,0,0,0.6)]"
                }`}
              />
            </div>
            {/* name and points: two lines, centred, never covered */}
            <div className={`mt-0.5 text-center leading-tight ${mine ? "text-(--faction-accent-text)" : "text-parchment/90"}`}>
              <span className="block whitespace-nowrap font-display text-[10px] leading-[13px] tracking-[0.04em] md:text-[12px] md:leading-[14px] md:tracking-[0.06em]">
                {f.name}
              </span>
              <span className="block whitespace-nowrap font-book text-[13px] leading-[15px] text-parchment/75 md:text-[14px]">
                {pts} pts <span className="text-parchment/50">· +{gain}/h</span>
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
