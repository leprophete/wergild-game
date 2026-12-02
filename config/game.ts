/**
 * $WERGILD — every tunable game parameter lives here (see SPEC.md, "Fichier de config").
 * Values are starting points, to be tuned after Season 0.
 */

// Rule 1 — Soldiers
export const TOKENS_PER_SOLDIER = 1_000;

// Rule 2 — Seniority & veteran bonus (force = soldiers × (1 + min(days, MAX) / MAX))
export const VETERAN_MAX_DAYS = 30;
/**
 * Diminishing force, applied to each BANNER's total force on each cell (not per player, so
 * splitting tokens over several wallets gains nothing). With F = a Banner's total on a cell:
 * effective force = F up to the threshold, then 2 × √(threshold × F) − threshold, floored —
 * continuous at the threshold and never above F (100 000 → 53 245).
 * A player's own force stays linear: floor(soldiers × veteran multiplier).
 * Same function in Postgres (public.effective_force, through cell_strength) and TypeScript (effectiveForce).
 */
export const DIMINISHING_THRESHOLD = 10000;

// Rule 3 — Factions
export const FACTION_COUNT = 5;
export const FACTION_SWITCHES_PER_SEASON = 1;
/** A Banner is closed to newcomers above this share of the total force of all registered players (reserve included). */
export const FACTION_CAP_PCT = 35;
/** …but only once the total force of all sworn players reaches this (few players: no cap). */
export const FACTION_CAP_MIN_FORCE = 500_000;

// Rule 4 — Deployment
export const MAX_FORCE_PER_CELL = 20_000;
export const COOLDOWN_MINUTES = 60;
/** Each Banner's Capital: an impregnable 2 × 2 camp in its homeland, from which its members can always deploy. */
export const BASE_CAMP_SIZE = 2;
/**
 * Forage: anyone may take an empty cell bordering their Banner's land. When a Serf (1 to
 * SERF_MAX_SOLDIERS soldiers, i.e. 1,000 – 9,999 tokens) takes one, each such cell still held, with
 * its Serf on it, at the full hour earns him FORAGE_RENOWN personal Renown.
 */
export const SERF_MAX_SOLDIERS = 9;
export const FORAGE_RENOWN = 1;

// Rule 5 — Control: a cell is "contested" when the top two Banners are within this gap.
export const CONTESTED_GAP_PCT = 10;

// Map — garrison strength drawn as quill pawns (total force on the cell):
// below MEDIUM = 1 pawn (weak), from MEDIUM = 2 pawns, from STRONG = 3 pawns.
export const GARRISON_MEDIUM = 400;
export const GARRISON_STRONG = 2000;

// Rule 7 — Score (hourly, on the full UTC hour)
export const CELL_POINTS = 1;
export const BONUS_CELL_POINTS = 3;
/** The Banner last in the season's points scores ×OUTSIDER_MULTIPLIER at every hour (all tied last; nobody if all level). */
export const OUTSIDER_MULTIPLIER = 1.5;

// Rule 12 — Terrain and Banner powers. Both are switched on per season (seasons.terrain,
// seasons.powers, chosen in /admin when the season is planned); a season without them plays the
// rules above unchanged. The same numbers live in Postgres (banner_strength, cell_points_for,
// score_tick, game_action, apply_balance in supabase/migrations/20261203120000_banners_and_terrain.sql).
/** A mine scores this many times a plain cell; for the Goblins, GOBLIN_MINE_MULTIPLIER instead. */
export const MINE_MULTIPLIER = 2;
export const GOBLIN_MINE_MULTIPLIER = 3;
/** The Banner holding a fortress counts its strength there ×FORTRESS_DEFENSE. */
export const FORTRESS_DEFENSE = 1.5;
/** Soldiers sent into a marsh stay COOLDOWN_MINUTES × MARSH_COOLDOWN_FACTOR. */
export const MARSH_COOLDOWN_FACTOR = 2;
/** The Banner that holds every ruin at the full hour scores its watchtowers ×RUINS_TOWER_MULTIPLIER. */
export const RUINS_TOWER_MULTIPLIER = 2;
/** Wretches: their strength counts ×UPRISING_MULTIPLIER on a cell where the season's leader stands. */
export const UPRISING_MULTIPLIER = 1.25;
/** Unburied: fresh tokens dilute their seniority only half as much (the other powers need no number). */
export const UNBURIED_DILUTION = 0.5;
/**
 * The Kings' bounty (with powers): each tick posts, for each open Banner's King, the cell where he
 * has the most soldiers (no Capital). Whoever takes it from his Banner during the next hour and
 * holds it at the full hour shares KING_BOUNTY_RENOWN among the takers on it, by force.
 */
export const KING_BOUNTY_RENOWN = 50;
/**
 * The war horn (with powers): a King sounds it over a cell, once every HORN_COOLDOWN_HOURS for his
 * Banner. If HORN_RALLY_MIN members (or HORN_RALLY_PCT of the Banner's active members if fewer,
 * never under 2) deploy or move onto it within HORN_RALLY_MINUTES, the cell scores
 * ×HORN_MULTIPLIER for that Banner for the next HORN_HOURS scored hours, whenever it holds it.
 */
export const HORN_COOLDOWN_HOURS = 6;
export const HORN_RALLY_MINUTES = 60;
export const HORN_RALLY_MIN = 5;
export const HORN_RALLY_PCT = 0.2;
export const HORN_HOURS = 6;
export const HORN_MULTIPLIER = 2;
/**
 * Banners opened step by step: a new season opens LAUNCH_BANNERS, plus each of BANNER_UNLOCKS whose
 * threshold of sworn players (wallets with a Banner and soldiers, excluded wallets aside) is met
 * when the season is planned. Never during a season.
 */
export const LAUNCH_BANNERS: ("goblins" | "changelings" | "knaves" | "unburied" | "wretches")[] = ["wretches", "goblins", "knaves"];
export const BANNER_UNLOCKS: { faction: "goblins" | "changelings" | "knaves" | "unburied" | "wretches"; sworn: number }[] = [
  { faction: "unburied", sworn: 150 },
  { faction: "changelings", sworn: 300 },
];

// Rule 8 — Seasons (all times stored and computed in UTC)
export const SEASON_DAYS = 14;
/** Seasons start on Monday 17:00 UTC (18:00 Paris in winter, 19:00 in summer). */
export const SEASON_START_WEEKDAY_UTC = 1;
export const SEASON_START_HOUR_UTC = 17;
/**
 * Season I start, ISO 8601 UTC (a Monday 17:00, e.g. "2026-12-07T17:00:00Z"). Empty until the
 * token launches: every page then shows Season 0, "The Proving Grounds" (the demo season), and the
 * countdown reads "Season I begins at launch". Season 0 never opens Season I by itself: once this
 * is set, plan Season I in /admin at this date (the admin form is prefilled with it).
 * Read through src/lib/season.ts, never directly.
 */
export const SEASON_ONE_STARTS_AT = "";
export const PROVING_GROUNDS = { number: 0, name: "The Proving Grounds" } as const;

// Rule 9 — Events
export const EVENT_NOTICE_HOURS = 6;
export const TITHE_SIZE = 3;
export const TITHE_MULTIPLIER = 3;
export const TITHE_HOURS = 24;
export const PLAGUE_SIZE = 4;
export const RUSH_HOURS = 1;
/**
 * The Weekend Blitz: a BLITZ_SIZE × BLITZ_SIZE zone from Friday 17:00 to Sunday 17:00 UTC
 * (BLITZ_HOURS). The Renown won there is ranked apart; its top BLITZ_PODIUM are badged for ever.
 */
export const BLITZ_SIZE = 6;
export const BLITZ_HOURS = 48;
export const BLITZ_PODIUM = 3;

// Anti-cheat
export const ACTIONS_PER_MINUTE = 30;
export const RECONCILE_MINUTES = 10;
export const NONCE_TTL_MINUTES = 5;

// Map
export const GRID_W = 48;
export const GRID_H = 30;

// Chain
/** The mint whose balances are read (devnet test token until launch). Never shown as "the contract". */
export const TOKEN_MINT = process.env.NEXT_PUBLIC_TOKEN_MINT ?? "";
/**
 * The $WERGILD contract address shown on the home page (with a copy button), set by hand at launch.
 * While empty: no address, and no "Mint revoked" / "Dev wallets public" badges.
 */
export const CONTRACT_ADDRESS: string = "";
/** Rule 10 — the developer's wallet, published on /rules (set at launch). */
export const DEV_WALLET = process.env.NEXT_PUBLIC_DEV_WALLET ?? "";
/**
 * Rule 10 — excludedWallets: the dev wallet, the bundle wallets, the liquidity pool, the pump.fun
 * bonding curve, known exchanges. They cannot play, have no Champion, are never King and never
 * appear in a ranking. Published on /rules. Fill in at launch.
 */
export const EXCLUDED_WALLETS: string[] = [];

// Banner pages — each Banner's Telegram group (empty until it exists: the link is hidden)
export const FACTION_TELEGRAM_LINKS: Record<"goblins" | "changelings" | "knaves" | "unburied" | "wretches", string> = {
  goblins: "",
  changelings: "",
  knaves: "",
  unburied: "",
  wretches: "",
};

// Token & chain
/** pump.fun tokens use 6 decimals. */
export const TOKEN_DECIMALS = 6;
export const SOLANA_CLUSTER: "devnet" | "mainnet-beta" = "devnet";
/** "Recruit" / "Buy $WERGILD" link — pump.fun or Jupiter once the token exists. */
export const BUY_URL = "https://pump.fun";

// The Monk's Chronicle (one line per scored hour, from real data only)
/** lines shown on /chronicle, and under the map */
export const CHRONICLE_PAGE_LINES = 20;
export const CHRONICLE_MAP_LINES = 3;
/** Post each line on X (postMonkLine). Off until the monk's X account exists. */
export const MONK_X_ENABLED = false;

// Session (Sign-In With Solana)
export const SESSION_DAYS = 7;
