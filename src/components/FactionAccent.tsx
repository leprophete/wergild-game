"use client";

import { useEffect, useState } from "react";
import type { FactionId } from "@/lib/factions";
import { useSession } from "@/components/wallet/SessionProvider";

/** Each Banner's accent (its own colour, as in SPEC). */
const ACCENT: Record<FactionId, string> = {
  goblins: "#7FA83A",
  changelings: "#6FA9C8",
  knaves: "#7A2E3B",
  unburied: "#6B6F80",
  wretches: "#C4502F",
};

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
  const faction = preview && preview in ACCENT ? preview : session.status === "signed-in" ? (session.me?.faction ?? null) : null;
  useEffect(() => {
    const root = document.documentElement;
    if (faction) {
      root.style.setProperty("--faction-accent", ACCENT[faction]);
      root.dataset.faction = faction;
    } else {
      root.style.removeProperty("--faction-accent");
      delete root.dataset.faction;
    }
  }, [faction]);
  return null;
}
