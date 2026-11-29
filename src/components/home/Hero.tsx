"use client";

import Link from "next/link";
import { useState } from "react";
import { BUY_URL, CONTRACT_ADDRESS, TOKENS_PER_SOLDIER } from "@config/game";
import { FACTIONS } from "@/lib/factions";
import type { MapPayload } from "@/lib/map/remote";
import { shownSeason } from "@/lib/season";
import { Crown } from "@/components/map/TopBar";

/* eslint-disable @next/next/no-img-element */

/**
 * The live strip: the five Banners as on top of the map (the same tall banners), each with its
 * name and season score, the crown over the leader — the same figures as the map's banner bar
 * (payload.scores, payload.lastHour), refreshed with the live map. Before the war: "—".
 * Phones: a row that scrolls sideways.
 */
function LiveStrip({ payload }: { payload: MapPayload | null }) {
  const open = payload ? shownSeason(payload.season).open : false;
  const ranked = open && payload ? [...FACTIONS].sort((a, b) => payload.scores[b.id] - payload.scores[a.id]) : FACTIONS;
  const leader = open && payload && payload.scores[ranked[0].id] > 0 ? ranked[0].id : null;
  return (
    <div className="w-full max-w-3xl">
      <div className="mb-1 flex items-center justify-center gap-2 font-display text-[10px] tracking-[0.25em] text-parchment/90 sm:text-[11px]">
        {open && <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#c0392b]" />}
        {open ? "Live · the war for the map" : "The war begins at launch"}
      </div>
      <ul className="-mx-4 flex snap-x gap-1 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:justify-center sm:gap-6 sm:overflow-visible sm:px-0">
        {ranked.map((f) => (
          <li key={f.id} className="flex w-[92px] shrink-0 snap-center flex-col items-center text-center sm:w-[118px]">
            <span className="flex h-[13px] items-end">{f.id === leader && <Crown className="h-[11px] w-[22px]" />}</span>
            <img src={f.banner} alt="" draggable={false} className="h-[62px] w-auto drop-shadow-[0_4px_6px_rgba(0,0,0,0.7)] sm:h-[78px]" />
            <span className="mt-0.5 whitespace-nowrap font-display text-[10px] tracking-[0.04em] text-parchment/90 sm:text-[12px]">{f.name}</span>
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
    </div>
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
 * The first screen of the home page: what the token is, in five seconds. It fits the first screen
 * on every device (min-height of the viewport under the header, nothing below needed).
 */
export default function Hero({ payload }: { payload: MapPayload | null }) {
  return (
    <section
      aria-labelledby="hero-title"
      className="relative isolate -mt-8 flex min-h-[calc(100svh-3.5rem)] [text-shadow:0_2px_10px_rgba(0,0,0,0.95),0_0_2px_rgba(0,0,0,0.8)] flex-col items-center justify-center gap-[clamp(0.7rem,2.4svh,1.5rem)] py-4 text-center"
    >
      {/* the site's illustration (the grimoire on the desk), full bleed, darkened for the text:
          0.55 black in the middle, darker towards the foot, which melts into the page */}
      <div aria-hidden className="absolute inset-y-0 left-1/2 -z-10 w-screen -translate-x-1/2 overflow-hidden">
        <picture>
          <source media="(max-width: 767px)" srcSet="/book/desk_closed_mobile.webp" />
          <img src="/book/desk_closed.webp" alt="" className="h-full w-full object-cover object-center" fetchPriority="high" />
        </picture>
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_45%,rgba(0,0,0,0.55)_0%,rgba(0,0,0,0.62)_60%,rgba(0,0,0,0.72)_100%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(0,0,0,0)_45%,rgba(0,0,0,0.45)_78%,#141210_100%)]" />
      </div>
      <h1 id="hero-title" className="font-display text-[clamp(34px,8.5vw,92px)] font-bold leading-[1.02] tracking-[0.02em] text-[#f3e6c8]">
        Your bag is an army.
      </h1>
      <p className="max-w-2xl text-balance font-book text-[clamp(16px,2.4vw,23px)] leading-snug text-parchment/85">
        {TOKENS_PER_SOLDIER.toLocaleString("en-US")} $WERGILD = 1 soldier. Five Banners fight for the map. Sell, and your land rots.
      </p>
      <LiveStrip payload={payload} />
      <div className="flex flex-wrap justify-center gap-3">
        <a
          href={BUY_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="min-w-[150px] rounded-md bg-gold px-6 py-2.5 text-center font-semibold text-charcoal shadow-[0_0_24px_rgba(201,162,75,0.35)] hover:brightness-110"
        >
          Buy $WERGILD ↗
        </a>
        <Link href="/map" className="min-w-[150px] rounded-md border border-gold/60 px-6 py-2.5 text-center font-semibold text-gold hover:bg-gold/10">
          Enter the war
        </Link>
      </div>
      <ContractAddress />
      <ul className="flex flex-wrap justify-center gap-2 font-book text-[12px] sm:text-[13px]">
        {CONTRACT_ADDRESS && (
          <>
            <li className={badge}>Mint revoked</li>
            <li className={badge}>Dev wallets public</li>
          </>
        )}
        <li>
          <Link href="/tithe" className={`${badge} block hover:border-gold/50 hover:text-parchment`}>
            10% to charity
          </Link>
        </li>
      </ul>
    </section>
  );
}
