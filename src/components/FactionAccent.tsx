"use client";

import { useEffect, useState } from "react";
import { FACTION_BY_ID, type FactionId } from "@/lib/factions";
import { useSession } from "@/components/wallet/SessionProvider";


/**
 * The site takes the colours of the player's Banner: once a sworn player is signed in,
 * --faction-accent (and data-faction) are set on <html>; visitors keep the gold.
 * Development: ?accent=<banner> previews it without signing in.
 */
export function FactionAccent() {
  const session = useSession();
  const [preview] = useState(() =>
    process.env.NODE_ENV !== "production" && typeof window !== "undefined"
      ? (new URLSearchParams(location.search).get("accent") as FactionId | null)
      : null,
  );
  const faction = preview && preview in FACTION_BY_ID ? preview : session.status === "signed-in" ? (session.me?.faction ?? null) : null;
  useEffect(() => {
    const root = document.documentElement;
    if (faction) {
      root.style.setProperty("--faction-accent", FACTION_BY_ID[faction].color);
      root.dataset.faction = faction;
    } else {
      root.style.removeProperty("--faction-accent");
      delete root.dataset.faction;
    }
  }, [faction]);
  return null;
}
