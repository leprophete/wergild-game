"use client";

import { shownSeason } from "@/lib/season";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { TOKENS_PER_SOLDIER } from "@config/game";
import { FACTIONS } from "@/lib/factions";
import { useLiveMap } from "@/lib/map/useLiveMap";
import { roman } from "@/lib/roman";
import { supabaseConfigured } from "@/lib/supabase/client";
import { SeasonClock } from "@/components/map/TopBar";
import { Conquer, RaiseArmy } from "@/components/Engravings";
import { Divider } from "@/components/Ornaments";
import { BannerStrip } from "@/components/home/Hero";
import TitleScreen from "@/components/home/TitleScreen";
import { duckMusic, unduckMusic } from "@/lib/audio/music";

/* eslint-disable @next/next/no-img-element */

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
    <>
      {/* the first screen: a video-game title screen, the chapel and its grimoire */}
      <TitleScreen />

      {/* below it: the five Banners, the season clock, the prologue, the three scrolls */}
      <div className="mx-auto max-w-6xl px-4 pb-16 pt-12 md:px-6">
        <BannerStrip payload={payload} />
        <div className="mt-8 flex flex-col items-center gap-5 text-center">
          <p className="font-book text-lg text-parchment/80" suppressHydrationWarning>
            <SeasonClock season={season ? shownSeason(season) : null} label="long" labelClass="font-display text-xs tracking-[0.25em] text-gold/80" />
          </p>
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
          $WERGILD is a memecoin. It has no guaranteed value and no promise of gain; you can lose everything you put in.
          The game gives no money reward. <Link href="/rules#risks" className="underline hover:text-parchment">Read the risks.</Link>
        </footer>
      </div>
    </>
  );
}
