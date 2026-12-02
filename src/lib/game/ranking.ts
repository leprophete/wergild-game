import type { FactionId } from "@/lib/factions";

export interface RankingResponse {
  season: { number: number; name: string } | null;
  factions: { id: FactionId; points: number; lastHour: number }[];
  /** best Renown first */
  players: { rank: number; wallet: string; faction: FactionId | null; renown: number }[];
  /** the signed-in player's line, even outside the top list */
  me: { rank: number; wallet: string; faction: FactionId | null; renown: number } | null;
  lastTick: number | null;
  /** the Weekend Blitz under way, or the last one (this season): the Renown won in its zone */
  blitz?: {
    startsAt: number;
    endsAt: number;
    zone: { x: number; y: number; w: number; h: number };
    players: { rank: number; wallet: string; faction: FactionId | null; renown: number }[];
  } | null;
}
