"use client";

import { shownSeason } from "@/lib/season";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BUY_URL, TOKENS_PER_SOLDIER } from "@config/game";
import { FACTIONS } from "@/lib/factions";
import type { MapPayload } from "@/lib/map/remote";
import { useLiveMap } from "@/lib/map/useLiveMap";
import { roman } from "@/lib/roman";
import { supabaseConfigured } from "@/lib/supabase/client";
import { Countdown } from "@/components/map/TopBar";
import { Conquer, RaiseArmy } from "@/components/Engravings";
import { Divider } from "@/components/Ornaments";
import { duckMusic, unduckMusic } from "@/lib/audio/music";

/* eslint-disable @next/next/no-img-element */

/**
 * The grimoire "$WERGILD — Season N": an old calf binding seen three-quarters, blind-tooled frames
 * (scripts/gen-cover.mjs), a spine with raised bands, the page block on top. Real CSS 3D, no WebGL.
 * A click opens it straight onto the war: the map page (the page turns).
 */
function Grimoire({ payload }: { payload: MapPayload | null }) {
  const season = payload ? shownSeason(payload.season) : null;
  const seasonNumber = season?.number ?? null;
  const seasonName = season?.name ?? null;

  return (
    <div className="flex flex-col items-center">
      <Link href="/map" aria-label="Open the grimoire: enter the war" className="grimoire group relative block">
        {/* its shadow on the table */}
        <span aria-hidden className="grimoire-shadow" />
        <span className="grimoire-3d">
          <span aria-hidden className="grimoire-face grimoire-back" />
          <span aria-hidden className="grimoire-face grimoire-top" />
          <span aria-hidden className="grimoire-face grimoire-bottom" />
          <span aria-hidden className="grimoire-face grimoire-edge" />
          <span aria-hidden className="grimoire-face grimoire-spine">
            <span className="grimoire-label">$WERGILD</span>
          </span>
          {/* the front board; the title gilt-stamped in the centre panel */}
          <span className="grimoire-face grimoire-front">
            <span className="grimoire-panel">
              <span className="grimoire-gilt font-display text-[calc(var(--bw)*0.064)] font-bold tracking-[0.06em]">$WERGILD</span>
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
        </span>
      </Link>
      <p className="mt-14 font-book text-[clamp(14px,2vw,17px)] italic text-parchment/60">“Every token has a price in blood.”</p>
      <span className="grimoire-hint mt-3 rounded-full border border-gold/40 px-3 py-1 font-book text-[11px] font-medium uppercase tracking-[0.2em] text-gold/80">
        Open the grimoire
      </span>
    </div>
  );
}

/** "Watch the prologue": the film in a modal. Nothing is downloaded before the click. */
function PrologueFilm() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 font-book text-[15px] italic text-parchment/75 underline decoration-gold/40 underline-offset-4 hover:text-parchment"
      >
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 text-gold" fill="currentColor" aria-hidden>
          <path d="M4 2.5v11l9-5.5z" />
        </svg>
        Watch the prologue
      </button>
      {open && (
        <dialog
          ref={dialog}
          onClose={() => {
            unduckMusic("film"); // the music comes back
            setOpen(false);
          }}
          onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
          aria-label="The prologue"
          className="prologue-film m-auto w-[min(92vw,960px)] overflow-visible bg-transparent p-0"
        >
          <div className="relative rounded-md border border-gold/40 bg-black shadow-[0_20px_60px_rgba(0,0,0,0.7)]">
            <video
              src="/video/prologue.mp4"
              poster="/video/prologue_poster.jpg"
              controls
              playsInline
              preload="none"
              autoPlay
              onPlay={() => duckMusic("film")}
              className="block aspect-video w-full rounded-md"
            />
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              aria-label="Close"
              className="absolute -top-10 right-0 px-2 text-2xl leading-none text-parchment/80 hover:text-parchment"
            >
              ×
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}

function Scroll({ n, title, children, art }: { n: number; title: string; children: React.ReactNode; art: React.ReactNode }) {
  return (
    <li className="relative px-2 pt-3">
      <div className="absolute inset-x-0 top-0 h-5 rounded-full bg-[linear-gradient(to_bottom,#4d3820,#b8925a_22%,#efdcae_42%,#c9a46a_64%,#5a4022)] shadow-[0_4px_8px_rgba(0,0,0,0.5)]" />
      <div className="mx-1 rounded-b-[3px] bg-[radial-gradient(ellipse_at_center,#efe3c6_0%,#e6d8b8_55%,#cdb88d_100%)] px-5 pb-5 pt-6 text-ink shadow-[inset_0_0_30px_rgba(110,80,40,0.35)]">
        <div className="flex items-baseline gap-2">
          <span className="font-display text-2xl font-bold text-[#8E1B1B]">{roman(n)}</span>
          <h3 className="font-display text-sm font-semibold tracking-[0.12em]">{title}</h3>
        </div>
        <div className="mt-2 h-20">{art}</div>
        <p className="mt-2 font-book text-[15px] leading-snug text-ink/90">{children}</p>
      </div>
    </li>
  );
}

export default function HomeClient() {
  const { payload } = useLiveMap(supabaseConfigured);
  const season = payload?.season ?? null;

  return (
    <div className="-mt-2">
      {/* the hook: the whole game in one line, readable before any scroll */}
      <h1 className="mx-auto mb-6 max-w-3xl text-balance text-center font-book text-[clamp(20px,3.4vw,30px)] leading-snug text-[#f3e6c8]">
        Hold $WERGILD. Every {TOKENS_PER_SOLDIER.toLocaleString("en-US")} tokens is a soldier. Choose a Banner. Conquer the map.
      </h1>
      <Grimoire payload={payload} />

      <div className="mt-8 flex flex-col items-center gap-5 text-center">
        {season && (
          <p className="font-book text-sm text-parchment/70" suppressHydrationWarning>
            <span className="font-display text-xs tracking-[0.25em] text-gold/80">THE KNELL IN </span>
            <span className="text-lg text-parchment">
              <Countdown endsAt={season.endsAt} />
            </span>
          </p>
        )}
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/map" className="min-w-[140px] rounded-md bg-gold px-6 py-2.5 text-center font-semibold text-charcoal hover:brightness-110">
            Play
          </Link>
          <a
            href={BUY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="min-w-[140px] rounded-md border border-gold/60 px-6 py-2.5 text-center font-semibold text-gold hover:bg-gold/10"
          >
            Buy $WERGILD ↗
          </a>
        </div>
        <PrologueFilm />
      </div>

      <Divider className="mt-10" />

      <section aria-labelledby="how" className="mx-auto max-w-5xl">
        <h2 id="how" className="text-center font-display text-sm tracking-[0.25em] text-gold">
          THE WAR IN THREE SCROLLS
        </h2>
        <ol className="mt-6 grid gap-6 md:grid-cols-3">
          <Scroll n={1} title="RAISE YOUR ARMY" art={<RaiseArmy className="h-full w-full" />}>
            Buy $WERGILD. Every {TOKENS_PER_SOLDIER.toLocaleString("en-US")} tokens in your wallet is one soldier, and
            soldiers held long enough become veterans.
          </Scroll>
          <Scroll
            n={2}
            title="SWEAR TO A BANNER"
            art={
              <div className="flex h-full items-end justify-center gap-2">
                {FACTIONS.map((f) => (
                  <img key={f.id} src={f.crest} alt={f.name} title={f.name} className="h-12 w-auto drop-shadow-[0_2px_2px_rgba(42,31,20,0.4)] sm:h-14" />
                ))}
              </div>
            }
          >
            Five Banners, five creeds. Pick yours: your soldiers will fight under its colours all season long.
          </Scroll>
          <Scroll n={3} title="CONQUER THE MAP" art={<Conquer className="h-full w-full" />}>
            Place your soldiers next to your Banner&apos;s land. The strongest Banner holds the field, and every hour each
            field held scores. Sell, and your land fades.
          </Scroll>
        </ol>
      </section>

      <footer className="mx-auto mt-14 max-w-2xl text-center text-xs leading-relaxed text-parchment/45">
        <nav className="mb-3 flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm text-parchment/70">
          <Link href="/rules" className="hover:text-parchment">
            The Rules
          </Link>
          <Link href="/ranking" className="hover:text-parchment">
            The Ranking
          </Link>
          <Link href="/archive" className="hover:text-parchment">
            The Chronicles
          </Link>
        </nav>
        $WERGILD is a memecoin. It has no guaranteed value and no promise of gain; you can lose everything you put in.
        The game gives no money reward. <Link href="/rules#risks" className="underline hover:text-parchment">Read the risks.</Link>
      </footer>
    </div>
  );
}
