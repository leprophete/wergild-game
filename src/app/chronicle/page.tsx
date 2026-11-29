import type { Metadata } from "next";
import Link from "next/link";
import { IM_Fell_English_SC } from "next/font/google";
import { SEASON_DAYS } from "@config/game";
import PageShell from "@/components/PageShell";
import { Divider } from "@/components/Ornaments";
import ChronicleScroll, { type ScrollEntry } from "@/components/chronicle/ChronicleScroll";
import { getServerReadSupabase } from "@/lib/supabase/client";
import { loadDemoEntries, loadMonkEntries } from "@/lib/game/monkServer";
import { monkBanner, monkLine, monkStamp, type MonkEntry } from "@/lib/game/monk";
import { FACTION_BY_ID } from "@/lib/factions";
import { isLaunched } from "@/lib/season";

export const metadata: Metadata = {
  title: "The Chronicle — $WERGILD",
  description: "One line for every knell of the war, written by the Monk from what truly happened that hour.",
};
export const revalidate = 60;

/** the drop caps' decorative serif */
const fellSC = IM_Fell_English_SC({ subsets: ["latin"], weight: "400", variable: "--nf-fell-sc" });

/** every knell of a season, with room to spare */
const SEASON_KNELLS = SEASON_DAYS * 24 + 24;
const DEMO_LINES = 5;

/** oldest first, as the roll was written */
const toScroll = (entries: MonkEntry[], seasonStart: number): ScrollEntry[] =>
  [...entries]
    .sort((a, b) => a.hour - b.hour)
    .map((e) => {
      const f = monkBanner(e.facts);
      return {
        hour: e.hour,
        stamp: monkStamp(e.facts.hour, seasonStart),
        text: monkLine(e.facts),
        banner: f ? { name: FACTION_BY_ID[f].name, color: FACTION_BY_ID[f].color } : null,
      };
    });

/**
 * /chronicle — the Monk's roll: one entry per knell of the current season, oldest at the top,
 * newest just above the rolled end (mortuary rolls grew by one entry at a time). Before launch,
 * while the season has no entry, the last hours of the demo season (Season 0) are shown too.
 */
export default async function ChroniclePage() {
  const sb = getServerReadSupabase();
  let entries: ScrollEntry[] = [];
  let demo: ScrollEntry[] = [];
  let failed = false;
  try {
    if (sb) {
      const { data: seasons, error } = await sb
        .from("seasons")
        .select("id, number, status, starts_at")
        .gte("number", 1)
        .in("status", ["active", "ended"])
        .order("number", { ascending: false })
        .limit(1);
      if (error) throw error;
      const season = seasons?.[0];
      if (season) entries = toScroll(await loadMonkEntries(sb, SEASON_KNELLS, season.id), Date.parse(season.starts_at));
      if (entries.length === 0 && !isLaunched()) {
        const d = await loadDemoEntries(sb, DEMO_LINES);
        if (d) demo = toScroll(d.entries, d.seasonStart);
      }
    }
  } catch (e) {
    console.error("chronicle page: read failed", e);
    failed = true;
  }

  return (
    <PageShell>
      <header className="text-center">
        <h1 className="font-display text-2xl tracking-[0.2em] text-gold">THE CHRONICLE</h1>
        <p className="mt-1 font-book text-lg italic text-parchment/70">At every knell, one line. Nothing is written that did not happen.</p>
      </header>

      <div className={`mt-6 ${fellSC.variable}`}>
        <ChronicleScroll
          entries={entries}
          demo={demo}
          notice={
            failed
              ? "The scriptorium is closed. Come back in a moment."
              : entries.length === 0
                ? "The Monk has trimmed his quill, but no knell has rung yet. The first line will be written at the first scored hour."
                : null
          }
        />
      </div>

      <Divider className="mt-10" />
      <p className="text-center font-book text-[15px] italic text-parchment/60">
        Wallets are cut short (7xQ…f2). The older seasons rest in{" "}
        <Link href="/archive" className="text-gold underline decoration-gold/40 underline-offset-4 hover:text-parchment">
          the Archive
        </Link>
        .
      </p>
    </PageShell>
  );
}
