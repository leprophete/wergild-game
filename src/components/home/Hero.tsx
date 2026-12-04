"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { BUY_URL, CONTRACT_ADDRESS, TOKENS_PER_SOLDIER } from "@config/game";
import { FACTIONS } from "@/lib/factions";
import type { MapPayload } from "@/lib/map/remote";
import { roman } from "@/lib/roman";
import { shownSeason } from "@/lib/season";
import { Crown } from "@/components/map/TopBar";

/* eslint-disable @next/next/no-img-element */

/** the cover's swing on its spine (globals.css .grimoire.is-opening) */
const OPEN_MS = 800;
/** prefers-reduced-motion: a plain fade (globals.css .grimoire-stage.is-fading) */
const FADE_MS = 300;

type Opening = "swing" | "fade" | null;

/** Whether the hero is worth animating: on screen, in a visible tab. */
function useOnScreen(ref: React.RefObject<HTMLElement | null>) {
  const [seen, setSeen] = useState(true);
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting));
    io.observe(el);
    const vis = () => setShown(document.visibilityState === "visible");
    vis();
    document.addEventListener("visibilitychange", vis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", vis);
    };
  }, [ref]);
  return seen && shown;
}

interface Mote {
  x: number;
  y: number;
  r: number;
  vy: number;
  phase: number;
  a: number;
}

/**
 * Dust in the pillar of light: at most 15 tiny gold motes (10 on phones), rising and drifting
 * slowly, kept inside the pillar's core. 30 frames a second at most; nothing drawn while paused,
 * nothing at all with prefers-reduced-motion.
 */
function PillarDust({ active }: { active: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !active) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const count = window.matchMedia("(max-width: 767px)").matches ? 10 : 15;
    let w = 0;
    let h = 0;
    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(canvas);
    // half-width of the pillar's core at height y: it widens a little towards the foot
    const half = (y: number) => (w / 2) * (0.6 + 0.3 * (y / h));
    const spawn = (anywhere: boolean): Mote => {
      const y = anywhere ? Math.random() * h : h * (0.85 + Math.random() * 0.15);
      return {
        y,
        x: w / 2 + (Math.random() * 2 - 1) * half(y) * 0.9,
        r: 0.5 + Math.random() * 1.1,
        vy: 5 + Math.random() * 9,
        phase: Math.random() * Math.PI * 2,
        a: 0.35 + Math.random() * 0.45,
      };
    };
    const motes = Array.from({ length: count }, () => spawn(true));
    let raf = 0;
    let last = 0;
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      if (t - last < 33) return; // 30 fps at most
      const dt = last ? Math.min((t - last) / 1000, 0.1) : 0;
      last = t;
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        m.y -= m.vy * dt;
        m.x += Math.sin(t / 2400 + m.phase) * 6 * dt;
        if (m.y < 0 || Math.abs(m.x - w / 2) > half(m.y)) motes[i] = spawn(false);
        // they fade in at the foot of the beams and out towards the top
        const fade = Math.min(1, m.y / (h * 0.25), (h - m.y) / (h * 0.12));
        ctx.globalAlpha = Math.max(0, m.a * fade);
        ctx.fillStyle = "#f3d58c";
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      ctx.clearRect(0, 0, w, h);
    };
  }, [active]);
  return <canvas ref={ref} aria-hidden className="hero-dust" />;
}

/** Opening the grimoire: the front board swings open on its spine, then the map. One at a time. */
function useOpenGrimoire() {
  const router = useRouter();
  const [opening, setOpening] = useState<Opening>(null);
  const busy = useRef(false);
  useEffect(() => router.prefetch("/map"), [router]);
  const open = useCallback(() => {
    if (busy.current) return;
    busy.current = true;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setOpening(still ? "fade" : "swing");
    window.setTimeout(() => router.push("/map"), still ? FADE_MS : OPEN_MS);
  }, [router]);
  return { opening, open };
}

/**
 * The grimoire "$WERGILD — Season N": an old calf binding seen three-quarters, blind-tooled frames
 * (scripts/gen-cover.mjs), a spine with raised bands, the page block on top. Real CSS 3D, no WebGL.
 * It floats in the light; hovered, it rises and the light on it grows. Clicked, the cover opens.
 */
function Grimoire({ payload, opening, onOpen }: { payload: MapPayload | null; opening: Opening; onOpen: () => void }) {
  const season = payload ? shownSeason(payload.season) : null;
  const seasonNumber = season?.number ?? null;
  const seasonName = season?.name ?? null;
  return (
    <div className={`grimoire-stage ${opening === "fade" ? "is-fading" : ""}`}>
      {/* its shadow on the ground, under the floating book */}
      <div aria-hidden className="hero-ground-shadow" />
      <div className="grimoire-float">
        {/* data-no-turn: the cover opens first, then the map (no page-turn transition) */}
        <a
          href="/map"
          data-no-turn
          onClick={(e) => {
            if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            onOpen();
          }}
          aria-label="Open the grimoire: enter the war"
          className={`grimoire relative block ${opening === "swing" ? "is-opening" : ""}`}
        >
          <span aria-hidden className="grimoire-shadow" />
          <span className="grimoire-3d">
            <span aria-hidden className="grimoire-face grimoire-back" />
            <span aria-hidden className="grimoire-face grimoire-top" />
            <span aria-hidden className="grimoire-face grimoire-bottom" />
            <span aria-hidden className="grimoire-face grimoire-edge" />
            <span aria-hidden className="grimoire-face grimoire-spine">
              <span className="grimoire-label">$WERGILD</span>
            </span>
            {/* the first leaf, under the cover: seen when it opens */}
            <span aria-hidden className="grimoire-face grimoire-leaf" />
            {/* the front board, hinged on the spine: outside (the title gilt-stamped) and inside */}
            <span className="grimoire-cover">
              <span className="grimoire-face grimoire-front">
                {/* the light from above falling on the board */}
                <span aria-hidden className="grimoire-sheen" />
                <span className="grimoire-panel">
                  <span className="grimoire-title">
                    <span className="grimoire-gilt font-display text-[calc(var(--bw)*0.064)] font-bold tracking-[0.06em]">$WERGILD</span>
                  </span>
                  <svg viewBox="0 0 120 14" aria-hidden className="mt-[4%] w-[78%] text-[#c9a24b]/80" fill="none" stroke="currentColor" strokeWidth="1.1">
                    <path d="M4 7h40M76 7h40M50 7c3-5 17-5 20 0c-3 5-17 5-20 0z" />
                    <circle cx="60" cy="7" r="1.8" fill="currentColor" />
                  </svg>
                  <span className="grimoire-gilt mt-[5%] font-display text-[calc(var(--bw)*0.024)] tracking-[0.2em]">
                    {seasonNumber === null ? "THE FIVE BANNERS" : `SEASON ${roman(seasonNumber)}`}
                  </span>
                  {seasonName && (
                    <span className="mt-[3%] font-book text-[calc(var(--bw)*0.03)] italic leading-tight text-[#e2c486]/75">{seasonName}</span>
                  )}
                </span>
              </span>
              <span aria-hidden className="grimoire-face grimoire-cover-in" />
            </span>
          </span>
        </a>
      </div>
    </div>
  );
}

/**
 * The five Banners, under the hero: the map's tall banners, each with its name and season score,
 * the crown over the leader — the same figures as the map's banner bar (payload.scores,
 * payload.lastHour), refreshed with the live map. Before the war: "—". Phones: a sideways row.
 */
export function BannerStrip({ payload }: { payload: MapPayload | null }) {
  const open = payload ? shownSeason(payload.season).open : false;
  const ranked = open && payload ? [...FACTIONS].sort((a, b) => payload.scores[b.id] - payload.scores[a.id]) : FACTIONS;
  const leader = open && payload && payload.scores[ranked[0].id] > 0 ? ranked[0].id : null;
  return (
    <section aria-label="The five Banners" className="mx-auto w-full max-w-4xl">
      <div className="mb-2 flex items-center justify-center gap-2 font-display text-[11px] tracking-[0.25em] text-gold/85">
        {open && <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#c0392b]" />}
        {open ? "Live · the war for the map" : "The war begins at launch"}
      </div>
      <ul className="-mx-4 flex snap-x gap-1 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:justify-center sm:gap-6 sm:overflow-visible sm:px-0">
        {ranked.map((f, i) => (
          <li key={f.id} className="flex w-[112px] shrink-0 snap-center flex-col items-center text-center sm:w-[150px]">
            <span className="flex h-[16px] items-end">{f.id === leader && <Crown className="h-[14px] w-[28px]" />}</span>
            {/* they sway in the wind, as on the map; each its own beat */}
            <img
              src={f.banner}
              alt=""
              draggable={false}
              style={{ animationDelay: `${-i * 1.3}s` }}
              className="banner-sway h-[130px] w-auto drop-shadow-[0_6px_8px_rgba(0,0,0,0.7)] sm:h-[180px]"
            />
            <span className="mt-2 whitespace-nowrap font-display text-[10px] tracking-[0.04em] text-parchment/90 sm:text-[12px]">{f.name}</span>
            {open && payload ? (
              <span
                className="whitespace-nowrap font-book text-[13px] leading-tight text-parchment/85 sm:text-[14px]"
                aria-label={`${f.name}: ${payload.scores[f.id]} points, +${payload.lastHour[f.id]} last hour`}
              >
                {payload.scores[f.id].toLocaleString("en-US")} pts{" "}
                <span className="text-gold/80">+{payload.lastHour[f.id].toLocaleString("en-US")}/h</span>
              </span>
            ) : (
              <span aria-label="No score before launch" className="font-book text-[13px] leading-tight text-parchment/50">
                —
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The token's contract address, with a copy button. Hidden while config leaves it empty. */
function ContractAddress() {
  const [copied, setCopied] = useState(false);
  if (!CONTRACT_ADDRESS) return null;
  return (
    <div className="flex max-w-full items-center gap-2 rounded-md border border-gold/25 bg-black/20 px-3 py-1.5 font-mono text-[11px] text-parchment/75 sm:text-[12px]">
      <span className="shrink-0 font-display text-[10px] tracking-[0.2em] text-gold/70">CA</span>
      <span className="truncate" title={CONTRACT_ADDRESS}>
        {CONTRACT_ADDRESS}
      </span>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(CONTRACT_ADDRESS);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            /* clipboard refused: the address stays selectable */
          }
        }}
        className="shrink-0 rounded border border-gold/40 px-2 py-0.5 font-book text-[11px] text-gold hover:bg-gold/10"
        aria-label="Copy the contract address"
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

const badge = "rounded-full border border-gold/25 px-2.5 py-0.5 text-parchment/60";

/**
 * The first screen of the home page. Desktop: the grimoire (≈55 %) beside the pitch, all within the
 * first screen. Phones: the grimoire on top, a little smaller, the pitch under it.
 * The grimoire and "Open the grimoire" open its cover, then the map.
 */
export default function Hero({ payload }: { payload: MapPayload | null }) {
  const { opening, open } = useOpenGrimoire();
  const col = useRef<HTMLDivElement>(null);
  const active = useOnScreen(col);
  return (
    <section
      aria-labelledby="hero-title"
      className="-mt-4 grid items-center gap-x-8 gap-y-6 pb-6 pt-2 md:min-h-[calc(100svh-4.5rem)] md:grid-cols-[55fr_45fr] md:py-4"
    >
      {/* the grimoire's column, lit from above: pictures on black, blended with "screen" (the black
          vanishes), faded out towards the text. Back to front: the sky, the pillar, the book (its
          shadow, the light on its cover), the pillar again over it, the dust, the mist at its foot. */}
      <div ref={col} className={`hero-col relative flex flex-col items-center justify-center self-stretch ${active ? "" : "is-paused"}`}>
        <div aria-hidden className="hero-light hero-light-back">
          <div className="hero-light-centre">
            <img src="/hero/light-sky.webp" alt="" className="hero-sky" fetchPriority="high" />
            <img src="/hero/light-pillar.webp" alt="" className="hero-pillar" />
          </div>
        </div>
        <Grimoire payload={payload} opening={opening} onOpen={open} />
        <div aria-hidden className="hero-light hero-light-front">
          <div className="hero-light-centre">
            <img src="/hero/light-pillar.webp" alt="" className="hero-pillar hero-pillar-front" />
            <PillarDust active={active} />
            <img src="/hero/light-mist.webp" alt="" className="hero-mist" />
          </div>
        </div>
        <p className="relative z-[3] mt-10 font-book text-[13px] italic text-parchment/55 md:mt-14 md:text-[14px]">“Every token has a price in blood.”</p>
      </div>

      <div className="flex flex-col items-center gap-4 text-center md:items-start md:text-left">
        <p className="font-display text-[12px] tracking-[0.3em] text-gold md:text-[13px]">YOUR BAG IS AN ARMY</p>
        <h1 id="hero-title" className="text-balance font-display text-[clamp(30px,4.2vw,58px)] font-bold leading-[1.06] text-[#f3e6c8]">
          {TOKENS_PER_SOLDIER.toLocaleString("en-US")} $WERGILD = 1&nbsp;soldier.
        </h1>
        <p className="max-w-xl font-book text-[clamp(17px,1.55vw,21px)] leading-snug text-parchment/85">
          Swear to a Banner. Hold the most land when the season ends, and your Banner takes the crown.
        </p>
        <p className="font-book text-[clamp(17px,1.55vw,21px)] italic text-parchment/70">Sell, and your land rots.</p>
        <div className="mt-1 flex flex-wrap justify-center gap-3 md:justify-start">
          <a
            href={BUY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="min-w-[165px] rounded-md bg-gold px-6 py-2.5 text-center font-semibold text-charcoal shadow-[0_0_24px_rgba(201,162,75,0.35)] hover:brightness-110"
          >
            Buy $WERGILD ↗
          </a>
          <button
            type="button"
            onClick={open}
            className="min-w-[165px] rounded-md border border-gold/60 px-6 py-2.5 text-center font-semibold text-gold hover:bg-gold/10"
          >
            Open the grimoire
          </button>
        </div>
        <ContractAddress />
        <ul className="flex flex-wrap justify-center gap-2 font-book text-[12px] sm:text-[13px] md:justify-start">
          {CONTRACT_ADDRESS && (
            <>
              <li className={badge}>Mint revoked</li>
              <li className={badge}>Dev wallets public</li>
            </>
          )}
          <li>
            <Link href="/tithe" className={`${badge} block hover:border-gold/50 hover:text-parchment`}>
              60% to the chapel
            </Link>
          </li>
        </ul>
      </div>
    </section>
  );
}
