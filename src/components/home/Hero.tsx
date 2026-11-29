"use client";

import Link from "next/link";
import { useState } from "react";
import { BUY_URL, TOKEN_MINT, TOKENS_PER_SOLDIER } from "@config/game";
import { FACTIONS } from "@/lib/factions";
import type { MapPayload } from "@/lib/map/remote";
import { shownSeason } from "@/lib/season";

/* eslint-disable @next/next/no-img-element */

const shortName = (name: string) => name.replace(/^The /, "");

/**
 * The live strip: the five Banners side by side, season score and last hour's gain — the same
 * figures as the map's banner bar (payload.scores, payload.lastHour), refreshed with the live map.
 * Before the war opens, the Banners stand without figures.
 */
function LiveStrip({ payload }: { payload: MapPayload | null }) {
  const open = payload ? shownSeason(payload.season).open : false;
  const ranked = open && payload ? [...FACTIONS].sort((a, b) => payload.scores[b.id] - payload.scores[a.id]) : FACTIONS;
  return (
    <div className="w-full max-w-3xl rounded-md border border-gold/30 bg-black/25 px-2 py-2 sm:px-4">
      <div className="mb-1.5 flex items-center justify-center gap-2 font-display text-[10px] tracking-[0.25em] text-gold/80">
        {open && <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#c0392b]" />}
        {open ? "LIVE · THE WAR FOR THE MAP" : "THE WAR BEGINS AT LAUNCH"}
      </div>
      <ul className="grid grid-cols-5 gap-1 sm:gap-3">
        {ranked.map((f) => (
          <li key={f.id} className="flex min-w-0 flex-col items-center text-center" style={{ color: f.color }}>
            <img src={f.crest} alt="" className="h-7 w-auto sm:h-9" />
            <span className="mt-0.5 w-full truncate font-display text-[8.5px] tracking-[-0.02em] sm:tracking-[0.06em] text-parchment/80 sm:text-[11px]">{shortName(f.name)}</span>
            {open && payload ? (
              <span className="font-book text-[12px] leading-tight text-parchment sm:text-[15px]" aria-label={`${f.name}: ${payload.scores[f.id]} points, +${payload.lastHour[f.id]} last hour`}>
                <b className="font-semibold">{payload.scores[f.id].toLocaleString("en-US")}</b>
                <span className="block text-[10px] text-gold/80 sm:inline sm:text-[12px]"> +{payload.lastHour[f.id].toLocaleString("en-US")}/h</span>
              </span>
            ) : (
              <span aria-hidden className="font-book text-[12px] text-parchment/35">—</span>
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
  if (!TOKEN_MINT) return null;
  return (
    <div className="flex max-w-full items-center gap-2 rounded-md border border-gold/25 bg-black/20 px-3 py-1.5 font-mono text-[11px] text-parchment/75 sm:text-[12px]">
      <span className="shrink-0 font-display text-[10px] tracking-[0.2em] text-gold/70">CA</span>
      <span className="truncate" title={TOKEN_MINT}>
        {TOKEN_MINT}
      </span>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(TOKEN_MINT);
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
      className="-mt-4 flex min-h-[calc(100svh-3.5rem-1rem)] flex-col items-center justify-center gap-[clamp(0.75rem,2.6svh,1.6rem)] py-3 text-center"
    >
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
        <li className={badge}>Mint revoked</li>
        <li className={badge}>Dev wallets public</li>
        <li>
          <Link href="/tithe" className={`${badge} block hover:border-gold/50 hover:text-parchment`}>
            10% to charity
          </Link>
        </li>
      </ul>
    </section>
  );
}
