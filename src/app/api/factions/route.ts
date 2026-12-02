import { NextResponse } from "next/server";
import { FACTION_CAP_MIN_FORCE, FACTION_CAP_PCT } from "@config/game";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { FactionId } from "@/lib/factions";
import type { BannerStatus } from "@/lib/game/types";
import { loadSeasonSetup, opensAt } from "@/lib/game/seasonRules";

export const dynamic = "force-dynamic";

/** GET /api/factions — public aggregates for /join: members, force, share, closed (35 % cap), sealed (rule 12). */
export async function GET() {
  const sb = getAdminSupabase();
  const [{ data, error }, setup] = await Promise.all([sb.rpc("banner_status"), loadSeasonSetup(sb).catch(() => null)]);
  if (error) {
    console.error("banner_status failed", error);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
  const rows = (data ?? []) as { faction_id: string; members: number; force: number; share_pct: number }[];
  // rule 3: the cap only applies once the realm's total force reaches FACTION_CAP_MIN_FORCE
  const capOn = rows.reduce((s, r) => s + Number(r.force), 0) >= FACTION_CAP_MIN_FORCE;
  const banners: BannerStatus[] = rows.map(
    (r: { faction_id: string; members: number; force: number; share_pct: number }) => ({
      faction: r.faction_id as FactionId,
      members: Number(r.members),
      force: Number(r.force),
      sharePct: Number(r.share_pct),
      closed: capOn && Number(r.share_pct) > FACTION_CAP_PCT,
      sealed: !!setup?.open && !setup.open.includes(r.faction_id as FactionId),
      opensAt: opensAt(r.faction_id as FactionId),
      powers: !!setup?.powers,
    }),
  );
  return NextResponse.json(banners, { headers: { "Cache-Control": "no-store" } });
}
