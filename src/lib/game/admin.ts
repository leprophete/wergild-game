export interface AdminState {
  wallet: string;
  seasons: {
    id: number;
    number: number;
    name: string;
    startsAt: number;
    endsAt: number;
    status: "scheduled" | "active" | "ended";
    winner: string | null;
  }[];
  events: {
    id: number;
    seasonNumber: number;
    type: "tithe" | "plague" | "rush" | "blitz";
    zone: { x: number; y: number; w: number; h: number } | null;
    announcedAt: number;
    startsAt: number;
    endsAt: number;
    appliedAt: number | null;
  }[];
  excluded: { wallet: string; faction: string | null }[];
  params: { label: string; value: string }[];
}

export interface FortressNameRow {
  seasonId: number;
  season: number;
  cell: number;
  wallet: string;
  name: string;
  status: "proposed" | "approved" | "rejected";
  proposedAt: number;
  /** what the word filter says today (null: nothing) */
  flag: string | null;
}
