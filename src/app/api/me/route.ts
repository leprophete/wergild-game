import { NextResponse } from "next/server";
import { EXCLUDED_WALLETS, FACTION_SWITCHES_PER_SEASON, GRID_W } from "@config/game";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getSessionWallet } from "@/lib/auth/session";
import { currentAgeDays, forceOf, rawForceOf, soldiersFromBalance, veteranMultiplier } from "@/lib/game/rules";
import type { FactionId } from "@/lib/factions";
import type { MeResponse } from "@/lib/game/types";
import { syncWallet } from "@/lib/chain/sync";
import { roman } from "@/lib/roman";

/** Re-read the chain at most this often on page loads (webhooks and the 10-min job do the rest). */
const STALE_MS = 60_000;

export const dynamic = "force-dynamic";

/** GET /api/me — profile, force, reserve, deployments of the signed-in wallet. */
export async function GET() {
  const wallet = await getSessionWallet();
  if (!wallet) return NextResponse.json({ error: "not_signed_in" }, { status: 401 });

  const sb = getAdminSupabase();
  const readPlayer = () => sb.from("players").select("*").eq("wallet", wallet).maybeSingle();
  let { data: p, error } = await readPlayer();
  if (p && (!p.balance_synced_at || Date.now() - Date.parse(p.balance_synced_at) > STALE_MS)) {
    try {
      await syncWallet(wallet);
      ({ data: p, error } = await readPlayer());
    } catch (e) {
      console.error("me: balance sync failed (showing last known balance)", e);
    }
  }
  if (error) {
    console.error("me: player read failed", error);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
  if (!p) return NextResponse.json({ error: "not_signed_in" }, { status: 401 });

  const { data: season } = await sb.from("seasons").select("id").eq("status", "active").maybeSingle();
  let deployments: MeResponse["deployments"] = [];
  let cellsHeld = 0;
  let renown = 0;
  let forageRenown = 0;
  let foraged = 0;
  if (season) {
    const [{ data: deps }, { data: score }, { count: foragedCount }] = await Promise.all([
      sb
        .from("deployments")
        .select("force, locked_until, cells!inner(x, y, owner_faction_id)")
        .eq("wallet", wallet)
        .eq("season_id", season.id),
      sb.from("player_scores").select("renown, forage_renown").eq("season_id", season.id).eq("wallet", wallet).maybeSingle(),
      sb.from("cells").select("id", { count: "exact", head: true }).eq("season_id", season.id).eq("forager_wallet", wallet),
    ]);
    foraged = foragedCount ?? 0;
    for (const d of deps ?? []) {
      const c = d.cells as unknown as { x: number; y: number; owner_faction_id: string | null };
      deployments.push({ cell: c.y * GRID_W + c.x, force: Number(d.force), lockedUntil: Date.parse(d.locked_until) });
      if (p.faction_id && c.owner_faction_id === p.faction_id) cellsHeld++;
    }
    deployments = deployments.sort((a, b) => a.cell - b.cell);
    renown = Number(score?.renown ?? 0);
    forageRenown = Number(score?.forage_renown ?? 0);
  }

  // permanent badges: top 10 Renown of past seasons (rule 8)
  const { data: badgeRows } = await sb
    .from("badges")
    .select("rank, seasons!inner(number)")
    .eq("wallet", wallet)
    .order("season_id", { ascending: false });
  const badges = (badgeRows ?? []).map((b) => {
    const n = (b.seasons as unknown as { number: number }).number;
    return `Season ${roman(n)} · #${b.rank} Renown`;
  });

  // the King: the largest holder of the Banner (display only); excluded wallets are never King
  const excluded = p.is_excluded || EXCLUDED_WALLETS.includes(wallet);
  let king = false;
  if (p.faction_id && !excluded && Number(p.balance) > 0) {
    const { data: top } = await sb
      .from("players")
      .select("wallet")
      .eq("faction_id", p.faction_id)
      .eq("is_excluded", false)
      .order("balance", { ascending: false })
      .order("wallet")
      .limit(1 + EXCLUDED_WALLETS.length);
    king = (top ?? []).find((t) => !EXCLUDED_WALLETS.includes(t.wallet))?.wallet === wallet;
  }

  const ageDays = currentAgeDays(Number(p.age_days), Date.parse(p.age_updated_at));
  const soldiers = soldiersFromBalance(String(p.balance));
  const rawForce = rawForceOf(soldiers, ageDays);
  const force = forceOf(soldiers, ageDays);
  const deployed = deployments.reduce((s, d) => s + d.force, 0);

  const me: MeResponse = {
    wallet,
    faction: (p.faction_id as FactionId | null) ?? null,
    excluded,
    balance: String(p.balance),
    soldiers,
    ageDays: Math.floor(ageDays * 10) / 10,
    veteranMultiplier: veteranMultiplier(ageDays),
    force,
    rawForce,
    reserve: Math.max(0, force - deployed),
    deployed,
    switchesLeft: Math.max(0, FACTION_SWITCHES_PER_SEASON - p.faction_switches),
    deployments,
    cellsHeld,
    renown,
    forageRenown,
    foraged,
    badges,
    king,
  };
  return NextResponse.json(me, { headers: { "Cache-Control": "no-store" } });
}
