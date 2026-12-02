import type { FactionId } from "@/lib/factions";

/**
 * LAND / WATER MASK of public/map/world@4x.webp — one character per cell (48 × 30).
 *   .  land (playable)
 *   ~  sea or river (not playable)
 *   =  bridge (playable, crosses the river)
 *
 * Built from the image: the sea by colour analysis, the river, the island and the
 * four bridges cell by cell from full-resolution crops; land cut off from every
 * homeland (islets) is treated as sea. Without the bridges the land splits in three:
 * the west (Goblins, Changelings), the east (Unburied, Wretches) and Knave's Hollow.
 *
 * STATUS: VALIDATED (12 Nov 2026) and applied to Season 0. To change it later: edit it at /dev/mask,
 * paste it here, then `npm run seed:gen -- remap` and run supabase/apply_world_mask.sql.
 */
export const WORLD_MASK: string[] = [
  "~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~", // 0
  "~~~...~~~~.......~~~~~~~~~~~~~...~~..~..~~~~~~~~", // 1
  "~~.....~..............~~~~~~~...............~~~~", // 2
  "~~~~~~.................~~~.~...............~~~~~", // 3
  "~~~~~...................~~....................~~", // 4
  "~~~......................~~...................~~", // 5
  "~........................~~...................~~", // 6
  "~~.......................~~...................~~", // 7
  "~~~.....................~~~...................~~", // 8
  "~~~.....................~~~...................~~", // 9
  "~~...................~~~~~~~~.................~~", // 10
  "~..................~~~~~~~~~~~................~~", // 11
  "~................===........====.............~~~", // 12
  "~~..............~~~~.........~~~.............~~~", // 13
  "~~..............~~~..........~~~..............~~", // 14
  "~~..............~~~..........~~~..............~~", // 15
  "~~~~.............~~~~.......~~~~..............~~", // 16
  "~~................~~~~.....~~~~...............~~", // 17
  "~...................==....===.................~~", // 18
  "~....................~~~~~~~...................~", // 19
  "~......................~~~~....................~", // 20
  "~~......................~~~....................~", // 21
  "~~.......................~~~..................~~", // 22
  "~~......................~~~~.................~~~", // 23
  "~~~~.~~................~~~~~.................~~~", // 24
  "~~~~~~~...............~~~~~................~~~~~", // 25
  "~~~~~~~~..............~~~~~.......~~~......~~~~~", // 26
  "~~~~~~~~~...~~~....~~~~~~~~.....~~~~~~~~~~~~~~~~", // 27
  "~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~", // 28
  "~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~", // 29
];

/** 2×2 base camps (top-left cell), on the landmarks the image draws. */
export const BASE_CAMPS: Record<FactionId, { x: number; y: number }> = {
  goblins: { x: 14, y: 6 }, // the mine entrances
  changelings: { x: 10, y: 17 }, // the stilt village in the fen
  knaves: { x: 24, y: 13 }, // the walled town on the island
  unburied: { x: 37, y: 4 }, // the ruined cathedral
  wretches: { x: 36, y: 19 }, // the burning windmill
};

/** Watchtowers (bonus cells, 3 points an hour): two per side of the river, two on the island. */
export const WATCHTOWER_CELLS: [number, number][] = [
  [13, 8],
  [34, 8],
  [9, 15],
  [38, 15],
  [13, 21],
  [34, 21],
  [22, 13],
  [26, 17],
];

/**
 * Terrain (display only for now: the rules do not read it yet). Engraved marks from
 * public/map/terrain/{kind}.webp (scripts/gen-terrain.mjs), each on its own land cell, never on
 * a bridge, a base camp or a watchtower (tests/terrain.test.ts).
 *   mine      the hills: two for the Gnawing Pits, one for each other homeland
 *   fortress  the four bridgeheads off Knave's Hollow, and the two marches between homelands
 *   marsh     the Cradle Fen, the east coast, the south
 *   ruins     the three ruins of Knave's Hollow
 */
export type TerrainKind = "mine" | "fortress" | "marsh" | "ruins";
export const TERRAIN_KINDS: TerrainKind[] = ["mine", "fortress", "marsh", "ruins"];
export const TERRAIN_CELLS: Record<TerrainKind, [number, number][]> = {
  mine: [
    [20, 4],
    [8, 10],
    [42, 4],
    [43, 22],
    [6, 23],
  ],
  fortress: [
    [16, 12],
    [32, 12],
    [19, 18],
    [29, 18],
    [10, 14],
    [40, 16],
  ],
  marsh: [
    [7, 20],
    [13, 22],
    [19, 23],
    [44, 19],
    [30, 26],
  ],
  ruins: [
    [20, 15],
    [28, 15],
    [22, 16],
  ],
};

const TERRAIN_BY_CELL = new Map<number, TerrainKind>(
  TERRAIN_KINDS.flatMap((k) => TERRAIN_CELLS[k].map(([x, y]) => [y * 48 + x, k] as [number, TerrainKind])),
);
/** The terrain of a cell (local id y * 48 + x), if any. */
export const terrainAt = (id: number): TerrainKind | null => TERRAIN_BY_CELL.get(id) ?? null;

/** Rule 12 — what each terrain does, in one line (shown when the season plays with terrain). */
export const TERRAIN_TEXT: Record<TerrainKind, { name: string; effect: string }> = {
  mine: { name: "Mine", effect: "2 pts/h" },
  fortress: { name: "Fortress", effect: "its holder counts ×1.5" },
  marsh: { name: "Marsh", effect: "soldiers stay 2 h" },
  ruins: { name: "Ruins", effect: "hold all three to double your watchtowers" },
};
