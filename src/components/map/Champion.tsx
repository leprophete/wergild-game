"use client";

import { useEffect, useState } from "react";
import { TOKENS_PER_SOLDIER } from "@config/game";
import { FACTION_BY_ID } from "@/lib/factions";
import { RANK_ORDER, standingOf } from "@/lib/game/ranks";
import type { PlayerState } from "@/lib/map/state";
import { ChampionFigure } from "./ChampionFigures";

const fmt = (n: number) => n.toLocaleString("en-US");

/**
 * The Champion, at the top of My Army: a figure for the player's rank (by $WERGILD balance;
 * King = the largest holder of the Banner), dressed in the Banner's colour, its rank, and how
 * many tokens to the next. Going up a rank: a gold flash (once, remembered per wallet).
 */
export function Champion({ player }: { player: PlayerState }) {
  const tokens = player.tokens ?? player.soldiers * TOKENS_PER_SOLDIER;
  const { rank, next } = standingOf(tokens, !!player.king);
  const f = FACTION_BY_ID[player.faction];
  const level = rank ? RANK_ORDER.indexOf(rank.id) : -1;

  const [flash, setFlash] = useState(0);
  useEffect(() => {
    const key = `wg_rank_${player.wallet}`;
    const was = Number(localStorage.getItem(key) ?? "-2");
    localStorage.setItem(key, String(level));
    // a first visit (nothing stored) is not a promotion
    if (was !== -2 && level > was) setFlash((n) => n + 1);
  }, [player.wallet, level]);

  return (
    <div className="mt-2 flex flex-col items-center text-center" style={{ "--banner": f.color } as React.CSSProperties}>
      <div key={flash} className={`relative h-[132px] w-[106px] ${flash ? "champion-flash" : ""}`}>
        <ChampionFigure rank={rank?.id ?? null} className="h-full w-full drop-shadow-[0_3px_3px_rgba(0,0,0,0.35)]" />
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
    </div>
  );
}
