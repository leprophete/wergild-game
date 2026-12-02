"use client";

import { useEffect, useRef, useState } from "react";
import { preload } from "react-dom";
import { TOKENS_PER_SOLDIER } from "@config/game";
import { FACTION_BY_ID } from "@/lib/factions";
import { RANK_ORDER, standingOf, type RankId } from "@/lib/game/ranks";
import type { PlayerState } from "@/lib/map/state";
import { ChampionFigure } from "./ChampionFigures";

const fmt = (n: number) => n.toLocaleString("en-US");

/**
 * The painted figures, one per rank (public/champions/, cut by scripts/gen-champions.mjs). The
 * Banner's parts (tabard, shield, flag) are a light grey in the image; "-mask" marks them, and
 * the page fills them with the Banner's colour (--banner), multiplied so the shading stays.
 */
export const IMAGE: Record<RankId, string> = {
  serf: "/champions/1-serf.webp",
  levy: "/champions/2-levy.webp",
  "man-at-arms": "/champions/3-man-at-arms.webp",
  knight: "/champions/4-knight.webp",
  lord: "/champions/5-lord.webp",
  king: "/champions/6-king.webp",
};
/** The gold glint runs over these ranks only. */
const GLINT: RankId[] = ["knight", "lord", "king"];
export const maskOf = (src: string) => src.replace(/\.webp$/, "-mask.webp");

/**
 * The Champion, at the top of My Army: the painted figure of the player's rank (by $WERGILD
 * balance; King = the largest holder of the Banner) before an arch in the Banner's colour, its
 * rank, and how many tokens to the next. Animated with transform and opacity only: it breathes,
 * rises a little on hover, a gold glint crosses the higher ranks; a new rank arrives with a gold
 * flash. Paused off screen and in a hidden tab; still with prefers-reduced-motion.
 */
export function Champion({ player }: { player: PlayerState }) {
  const tokens = player.tokens ?? player.soldiers * TOKENS_PER_SOLDIER;
  const { rank, next } = standingOf(tokens, !!player.king);
  const f = FACTION_BY_ID[player.faction];
  const level = rank ? RANK_ORDER.indexOf(rank.id) : -1;
  // under 1,000 tokens: the Serf's figure, faded (no rank yet)
  const shown: RankId = rank?.id ?? "serf";
  const src = IMAGE[shown];

  // only the current rank's figure and the next one are fetched ahead
  preload(src, { as: "image", fetchPriority: "high" });
  if (next) preload(IMAGE[next.rank.id], { as: "image", fetchPriority: "low" });

  // a promotion: flash and arrival (once, remembered per wallet; a first visit is not one)
  const [promoted, setPromoted] = useState(0);
  useEffect(() => {
    const key = `wg_rank_${player.wallet}`;
    const was = Number(localStorage.getItem(key) ?? "-2");
    localStorage.setItem(key, String(level));
    if (was !== -2 && level > was) setPromoted((n) => n + 1);
  }, [player.wallet, level]);

  // the image failed (not there yet): the provisional drawing instead
  const [broken, setBroken] = useState<string | null>(null);

  // pause the animations off screen or in a hidden tab
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    let onscreen = true;
    const sync = () => (el.dataset.paused = document.hidden || !onscreen ? "1" : "0");
    const io = new IntersectionObserver(([e]) => {
      onscreen = e.isIntersecting;
      sync();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", sync);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  const glint = !!rank && GLINT.includes(rank.id) && broken !== src;

  return (
    <div className="mt-2 flex flex-col items-center text-center" style={{ "--banner": f.color } as React.CSSProperties}>
      <div ref={boxRef} className="champion relative h-[220px] w-full max-w-[240px]" data-paused="0">
        {/* the arch behind the figure, in the Banner's colour */}
        <svg viewBox="0 0 100 120" preserveAspectRatio="none" aria-hidden className="absolute inset-x-[14%] bottom-[6px] top-[4px] h-[calc(100%-10px)] w-[72%] opacity-25">
          <path d="M4 120 L4 46 Q4 4 50 2 Q96 4 96 46 L96 120 Z" fill="var(--banner)" />
          <path d="M11 120 L11 48 Q11 12 50 10 Q89 12 89 48 L89 120" fill="none" stroke="#2a1f14" strokeWidth="1.2" />
        </svg>
        {/* the gold shadow under the feet (on hover) */}
        <span aria-hidden className="champion-shadow" />
        {/* lift (hover) › arrive (promotion) › breathe (at rest): each its own transform */}
        <div className="champion-lift absolute inset-0">
          <div key={`${shown}-${promoted}`} className={`absolute inset-0 ${promoted ? "champion-arrive" : ""}`}>
            <div className={`champion-breathe absolute inset-0 isolate ${rank ? "" : "opacity-40"}`}>
              {broken === src ? (
                <ChampionFigure rank={rank?.id ?? null} className="h-full w-full" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={src}
                  alt={rank ? rank.name : "No rank yet"}
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  onError={() => setBroken(src)}
                  className="h-full w-full object-contain object-bottom select-none"
                />
              )}
              {broken !== src && (
                <span
                  aria-hidden
                  className="champion-tint"
                  style={{ maskImage: `url(${maskOf(src)})`, WebkitMaskImage: `url(${maskOf(src)})` }}
                />
              )}
              {glint && (
                <span aria-hidden className="champion-glint" style={{ maskImage: `url(${src})`, WebkitMaskImage: `url(${src})` }}>
                  <span />
                </span>
              )}
            </div>
          </div>
        </div>
        {promoted > 0 && <span key={promoted} aria-hidden className="champion-flash" />}
      </div>
      <div className="mt-1 font-display text-[15px] font-semibold uppercase tracking-[0.16em] text-ink">
        {rank ? rank.name : "No rank yet"}
      </div>
      <div className="font-book text-[14px] italic text-ink/65">
        {rank?.id === "king"
          ? `The largest holder of ${f.name}`
          : next
            ? `${fmt(next.missing)} tokens to ${next.rank.name}`
            : `Hold the most of ${f.name} to be King`}
      </div>
      {player.renown !== undefined && (
        <div className="mt-0.5 font-book text-[14px] text-ink/80">
          {fmt(Math.round(player.renown))} Renown
          {(player.forageRenown ?? 0) > 0 && <span className="italic text-ink/65"> · {fmt(Math.round(player.forageRenown!))} from Forage</span>}
        </div>
      )}
      {rank?.id === "serf" && (
        <div className="font-book text-[13px] italic text-ink/60">A Serf earns Renown for each empty field foraged and held</div>
      )}
    </div>
  );
}
