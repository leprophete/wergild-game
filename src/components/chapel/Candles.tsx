"use client";

import { useEffect, useRef, useState } from "react";
import type { Tithe } from "@/data/tithes";
import { fmtDate, fmtSol, solscanTx } from "./format";

const COLS = 6;
const MIN_UNLIT = 12;

/**
 * One illuminated candle (public/chapel/, cut from the Chapel's artwork). Lit: the painted flame and a
 * soft warm halo that breathes very slowly. Unlit: the same candle in grey, without its flame.
 * Both are drawn at the same width, so the wax and the holder line up along the row.
 */
function Candle({ lit, delay }: { lit: boolean; delay: number }) {
  return (
    <span className="relative block w-full max-w-[50px]">
      {lit && <span aria-hidden className="candle-glow" style={{ animationDelay: `${-delay}s` }} />}
      {/* eslint-disable-next-line @next/next/no-img-element -- a small static cut-out, no layout to optimise */}
      <img
        src={lit ? "/chapel/candle.webp" : "/chapel/candle_unlit.webp"}
        alt=""
        width={160}
        height={lit ? 663 : 534}
        draggable={false}
        className={`relative block h-auto w-full ${lit ? "candle-lit" : "opacity-90"}`}
        style={lit ? { animationDelay: `${-delay}s` } : undefined}
      />
    </span>
  );
}

/** The Candles: one lit candle per handover for the chapel of Sachas, then unlit ones. */
export default function Candles({ tithes }: { tithes: Tithe[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);

  // close on a click elsewhere or Escape
  useEffect(() => {
    if (open === null) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const lit = tithes.length;
  let unlit = MIN_UNLIT;
  unlit += (COLS - ((lit + unlit) % COLS)) % COLS; // fill the last row
  const total = lit + unlit;

  return (
    <div ref={root}>
      {lit === 0 && <p className="mb-5 text-center text-[17px] italic text-parchment/55">No candle has been lit yet.</p>}
      <ul className="grid grid-cols-6 items-end gap-x-2 gap-y-6 sm:gap-x-3" aria-label={`${lit} candles lit`}>
        {Array.from({ length: total }, (_, i) => {
          const t = i < lit ? tithes[i] : null;
          const col = i % COLS;
          const delay = (i * 1.37) % 5.2;
          if (!t)
            return (
              <li key={i} className="flex items-end justify-center">
                <Candle lit={false} delay={0} />
              </li>
            );
          const isOpen = open === i;
          const align = col === 0 ? "left-0" : col === COLS - 1 ? "right-0" : "left-1/2 -translate-x-1/2";
          return (
            <li
              key={i}
              className="relative flex items-end justify-center"
              // hover for a mouse only: a tap opens through the click below (and closes with a tap elsewhere)
              onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(i)}
              onPointerLeave={(e) => e.pointerType === "mouse" && setOpen((o) => (o === i ? null : o))}
            >
              <button
                type="button"
                onClick={() => setOpen(i)}
                onFocus={() => setOpen(i)}
                aria-expanded={isOpen}
                aria-label={`Candle lit on ${fmtDate(t.date)}: ${fmtSol(t.amountSol)} SOL handed over for the chapel of Sachas`}
                className="flex w-full cursor-pointer items-end justify-center rounded-sm focus-visible:outline focus-visible:outline-1 focus-visible:outline-gold/70"
              >
                <Candle lit delay={delay} />
              </button>
              {isOpen && (
                // pb-2 bridges the gap so the pointer can reach the link
                <div className={`absolute bottom-full z-20 pb-2 ${align}`}>
                  <div role="tooltip" className="chapel-parchment w-60 rounded-sm px-3.5 py-2.5 text-[16px] leading-snug">
                    <div className="text-[15px] italic text-[#5a4630]">{fmtDate(t.date)}</div>
                    <div className="mt-0.5 font-semibold tabular-nums">{fmtSol(t.amountSol)} SOL</div>
                    <div>handed over for the chapel of Sachas</div>
                    <a
                      href={solscanTx(t.txSignature)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1.5 inline-block text-[#7a2418] underline decoration-[#7a2418]/40 underline-offset-4 hover:decoration-[#7a2418]"
                    >
                      View transaction
                    </a>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
