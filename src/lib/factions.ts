import { BASE_CAMPS } from "@/lib/map/mask";

export type FactionId = "goblins" | "changelings" | "knaves" | "unburied" | "wretches";

export interface Faction {
  id: FactionId;
  name: string;
  motto: string;
  homeland: string;
  /**
   * The Banner's colour: the one source for the map, the banner bar, the tooltip, the flags and
   * the site accent (SPEC palette). Never copy these hex values elsewhere.
   */
  color: string;
  /** War-mode hatching over the Banner's territory (a second cue besides the colour). */
  hatch: Hatch;
  /** Top-left cell of the 2×2 base camp. */
  base: { x: number; y: number };
  banner: string;
  crest: string;
  homelandImg: string;
}

export type Hatch = "vertical" | "horizontal" | "diagonal" | "dots" | "cross";

const img = (kind: string, id: FactionId) => `/factions/${kind}/${id}.png`;

export const FACTIONS: Faction[] = [
  {
    id: "goblins",
    name: "The Goblins",
    motto: "All that glitters is ours",
    homeland: "The Gnawing Pits",
    color: "#2B5FA8",
    hatch: "diagonal",
    base: BASE_CAMPS.goblins,
    banner: img("banners", "goblins"),
    crest: img("crests", "goblins"),
    homelandImg: img("homelands", "goblins"),
  },
  {
    id: "changelings",
    name: "The Changelings",
    motto: "We were never yours",
    homeland: "The Cradle Fen",
    color: "#2E7D4F",
    hatch: "horizontal",
    base: BASE_CAMPS.changelings,
    banner: img("banners", "changelings"),
    crest: img("crests", "changelings"),
    homelandImg: img("homelands", "changelings"),
  },
  {
    id: "knaves",
    name: "The Knaves",
    motto: "Nothing belongs to anyone",
    homeland: "Knave's Hollow",
    color: "#C9A227",
    hatch: "cross",
    base: BASE_CAMPS.knaves,
    banner: img("banners", "knaves"),
    crest: img("crests", "knaves"),
    homelandImg: img("homelands", "knaves"),
  },
  {
    id: "unburied",
    name: "The Unburied",
    motto: "No grave can hold us",
    homeland: "The Weeping Barrows",
    color: "#6B3FA0",
    hatch: "dots",
    base: BASE_CAMPS.unburied,
    banner: img("banners", "unburied"),
    crest: img("crests", "unburied"),
    homelandImg: img("homelands", "unburied"),
  },
  {
    id: "wretches",
    name: "The Wretches",
    motto: "We are the many",
    homeland: "The Burnt Fields",
    color: "#B3261E",
    hatch: "vertical",
    base: BASE_CAMPS.wretches,
    banner: img("banners", "wretches"),
    crest: img("crests", "wretches"),
    homelandImg: img("homelands", "wretches"),
  },
];

export const FACTION_BY_ID = Object.fromEntries(FACTIONS.map((f) => [f.id, f])) as Record<FactionId, Faction>;
export const FACTION_IDS = FACTIONS.map((f) => f.id);
