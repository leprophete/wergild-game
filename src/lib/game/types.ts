import type { FactionId } from "@/lib/factions";

/** GET /api/me */
export interface MeResponse {
  wallet: string;
  faction: FactionId | null;
  excluded: boolean;
  /** raw token balance (base units), as a string to keep precision */
  balance: string;
  soldiers: number;
  ageDays: number;
  veteranMultiplier: number;
  /** effective force (rule 2, diminishing above DIMINISHING_THRESHOLD): what counts everywhere */
  force: number;
  /** floor(soldiers × veteran multiplier), before the diminishing rule */
  rawForce: number;
  reserve: number;
  deployed: number;
  switchesLeft: number;
  /** my deployments in the active season, by local cell id (y * 48 + x) */
  deployments: { cell: number; force: number; lockedUntil: number }[];
  cellsHeld: number;
  renown: number;
  badges: string[];
  /** the largest holder of my Banner (by balance, excluded wallets aside): the Champion is King */
  king: boolean;
}

/** GET /api/factions */
export interface BannerStatus {
  faction: FactionId;
  members: number;
  force: number;
  sharePct: number;
  closed: boolean;
}
