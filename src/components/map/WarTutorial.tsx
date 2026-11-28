"use client";

import { useEffect, useRef, useState } from "react";
import { BONUS_CELL_POINTS, COOLDOWN_MINUTES, SEASON_DAYS, TOKENS_PER_SOLDIER, VETERAN_MAX_DAYS } from "@config/game";
import { FACTIONS } from "@/lib/factions";
import { Conquer, Mark, RaiseArmy } from "@/components/Engravings";
import { roman } from "@/lib/roman";
import { MAP_READY_EVENT } from "./MapLoader";

/* eslint-disable @next/next/no-img-element */

/**
 * "How the war works": four short pages over the map. Opens by itself once per browser, the
 * first time the map is seen (after the loading screen), and again from the "How the war works"
 * link in the side panel. Arrow keys turn the pages, Escape closes.
 */
const SEEN_KEY = "wg_war_tutorial_seen";
const OPEN_EVENT = "wg:war-tutorial";

export const openWarTutorial = () => window.dispatchEvent(new Event(OPEN_EVENT));

const n = (v: number) => v.toLocaleString("en-US");

const PAGES: { title: string; art: React.ReactNode; text: React.ReactNode }[] = [
  {
    title: "RAISE YOUR ARMY",
    art: <RaiseArmy className="h-full w-full" />,
    text: (
      <>
        Every <b>{n(TOKENS_PER_SOLDIER)} $WERGILD</b> in your wallet is one soldier. Hold them and they become veterans:
        after {VETERAN_MAX_DAYS} days each soldier fights <b>twice as hard</b>.
      </>
    ),
  },
  {
    title: "SWEAR TO A BANNER",
    art: (
      <div className="flex h-full items-end justify-center gap-1.5">
        {FACTIONS.map((f) => (
          <img key={f.id} src={f.crest} alt="" className="h-14 w-auto drop-shadow-[0_2px_2px_rgba(42,31,20,0.4)]" />
        ))}
      </div>
    ),
    text: (
      <>
        Pick one of the five Banners. You fight with all its members: your soldiers add up with theirs on every field.
      </>
    ),
  },
  {
    title: "TAKE THE LAND",
    art: <Conquer className="h-full w-full" />,
    text: (
      <>
        Place soldiers on a cell <b>touching your Banner&apos;s land</b>. The Banner with the <b>most force</b> on a cell
        holds it: to attack, bring more than the enemy. Fresh troops stay {COOLDOWN_MINUTES} min (wet ink).
      </>
    ),
  },
  {
    title: "HOLD AND SCORE",
    art: <Mark kind="hourglass" className="h-full w-full" />,
    text: (
      <>
        Every hour, each cell held scores <b>1 point</b> (a watchtower {BONUS_CELL_POINTS}). After {SEASON_DAYS} days the
        knell rings: the Banner with the most points wins the season. Sell your tokens and your soldiers leave.
      </>
    ),
  },
];

export default function WarTutorial() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);

  useEffect(() => {
    const show = () => {
      setPage(0);
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, show);

    // the first visit: once the loading screen has gone
    let timer: ReturnType<typeof setTimeout> | null = null;
    let seen = true;
    try {
      seen = localStorage.getItem(SEEN_KEY) === "1";
    } catch {
      /* storage blocked: never auto-open */
    }
    const onReady = () => {
      timer = setTimeout(show, 1000);
    };
    if (!seen) {
      if ((window as unknown as { __wgMapReady?: boolean }).__wgMapReady) onReady();
      else window.addEventListener(MAP_READY_EVENT, onReady, { once: true });
    }
    return () => {
      window.removeEventListener(OPEN_EVENT, show);
      window.removeEventListener(MAP_READY_EVENT, onReady);
      if (timer) clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const close = () => {
    setOpen(false);
    try {
      localStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* storage blocked */
    }
  };
  const last = page === PAGES.length - 1;
  const p = PAGES[page];

  return (
    <dialog
      ref={dialog}
      onClose={close}
      onClick={(e) => e.target === e.currentTarget && close()}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") setPage((i) => Math.min(PAGES.length - 1, i + 1));
        if (e.key === "ArrowLeft") setPage((i) => Math.max(0, i - 1));
      }}
      aria-labelledby="war-tuto-title"
      className="war-tutorial m-auto w-[min(92vw,440px)] overflow-visible bg-transparent p-0"
    >
      <div className="relative rounded-[3px] bg-[radial-gradient(ellipse_at_center,#efe3c6_0%,#e6d8b8_55%,#cdb88d_100%)] px-6 pb-5 pt-6 text-ink shadow-[inset_0_0_30px_rgba(110,80,40,0.35),0_24px_60px_rgba(0,0,0,0.7)]">
        <button
          type="button"
          onClick={close}
          aria-label="Close"
          className="absolute right-2 top-1.5 px-2 text-2xl leading-none text-ink/60 hover:text-ink"
        >
          ×
        </button>
        <p className="font-display text-[11px] tracking-[0.25em] text-[#8E1B1B]">HOW THE WAR WORKS</p>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="font-display text-2xl font-bold text-[#8E1B1B]">{roman(page + 1)}</span>
          <h2 id="war-tuto-title" className="font-display text-sm font-semibold tracking-[0.12em]">
            {p.title}
          </h2>
        </div>
        <div className="mt-3 h-24">{p.art}</div>
        <p className="mt-3 min-h-[6.5rem] font-book text-[16px] leading-snug text-ink/90 [&_b]:font-semibold">{p.text}</p>

        <div className="mt-4 flex items-center justify-between">
          <div className="flex gap-1.5" aria-hidden>
            {PAGES.map((_, i) => (
              <span key={i} className={`h-1.5 w-1.5 rounded-full ${i === page ? "bg-[#8E1B1B]" : "bg-ink/25"}`} />
            ))}
          </div>
          <div className="flex gap-2">
            {page > 0 && (
              <button
                type="button"
                onClick={() => setPage(page - 1)}
                className="rounded-md border border-ink/30 px-3 py-1.5 text-sm text-ink/80 hover:border-ink/60"
              >
                Back
              </button>
            )}
            <button
              type="button"
              autoFocus
              onClick={() => (last ? close() : setPage(page + 1))}
              className="rounded-md bg-[#8E1B1B] px-4 py-1.5 text-sm font-semibold text-parchment hover:brightness-110"
            >
              {last ? "To war!" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}

/** The link in the side panel that opens it again. */
export function HowTheWarWorks({ className = "" }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={openWarTutorial}
      className={`font-book text-[15px] italic text-gold/85 underline decoration-gold/40 underline-offset-4 hover:text-gold ${className}`}
    >
      How the war works
    </button>
  );
}
