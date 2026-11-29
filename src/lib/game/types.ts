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
  /** floor(soldiers × veteran multiplier): linear (the diminishing rule is on each Banner's total per cell) */
  force: number;
  /** same as force since rules v2 */
  rawForce: number;
  reserve: number;
  deployed: number;
  switchesLeft: number;
  /** my deployments in the active season, by local cell id (y * 48 + x) */
  deployments: { cell: number; force: number; lockedUntil: number }[];
  cellsHeld: number;
  renown: number;
  /** the part of my Renown earned by Forage (a Serf's foraged cells held at the full hour) */
  forageRenown: number;
  /** cells I foraged that still remember me */
  foraged: number;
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
