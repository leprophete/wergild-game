import { NextResponse } from "next/server";
import { EXCLUDED_WALLETS, FACTION_SWITCHES_PER_SEASON, GRID_W } from "@config/game";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getSessionWallet } from "@/lib/auth/session";
import { currentAgeDays, forceOf, rawForceOf, soldiersFromBalance, veteranMultiplier } from "@/lib/game/rules";
import type { FactionId } from "@/lib/factions";
import type { MeResponse } from "@/lib/game/types";
import { syncWallet } from "@/lib/chain/sync";
import { roman } from "@/lib/roman";
import { loadSeasonSetup } from "@/lib/game/seasonRules";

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
  let bestTake: MeResponse["bestTake"] = null;
  if (season) {
    const [{ data: deps }, { data: score }, { count: foragedCount }] = await Promise.all([
      sb
        .from("deployments")
        .select("force, locked_until, cells!inner(id, x, y, owner_faction_id)")
        .eq("wallet", wallet)
        .eq("season_id", season.id),
      sb.from("player_scores").select("renown, forage_renown").eq("season_id", season.id).eq("wallet", wallet).maybeSingle(),
      sb.from("cells").select("id", { count: "exact", head: true }).eq("season_id", season.id).eq("forager_wallet", wallet),
    ]);
    foraged = foragedCount ?? 0;
    // cells my Banner holds where I stand: db id → { local id, my force }
    const held = new Map<number, { cell: number; force: number }>();
    for (const d of deps ?? []) {
      const c = d.cells as unknown as { id: number; x: number; y: number; owner_faction_id: string | null };
      deployments.push({ cell: c.y * GRID_W + c.x, force: Number(d.force), lockedUntil: Date.parse(d.locked_until) });
      if (p.faction_id && c.owner_faction_id === p.faction_id) {
        cellsHeld++;
        held.set(Number(c.id), { cell: c.y * GRID_W + c.x, force: Number(d.force) });
      }
    }
    // the War Report's finest prize: of those cells, the ones my Banner took from another Banner
    // in the past 7 days (their latest change of owner); the one where I am strongest
    if (held.size > 0 && p.faction_id) {
      const { data: holds } = await sb
        .from("cell_holds")
        .select("cell_id, owner_faction_id, prev_faction_id, since")
        .eq("season_id", season.id)
        .in("cell_id", [...held.keys()])
        .gte("since", new Date(Date.now() - 7 * 86_400_000).toISOString())
        .order("since", { ascending: false })
        .order("id", { ascending: false });
      const latest = new Set<number>();
      let bestForce = -1;
      for (const h of holds ?? []) {
        const id = Number(h.cell_id);
        if (latest.has(id)) continue;
        latest.add(id);
        if (h.owner_faction_id !== p.faction_id || !h.prev_faction_id || h.prev_faction_id === p.faction_id) continue;
        const mine = held.get(id)!;
        if (mine.force > bestForce) {
          bestForce = mine.force;
          bestTake = { cell: mine.cell, from: h.prev_faction_id as FactionId, at: Date.parse(h.since) };
        }
      }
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
  // the Weekend Blitz's podiums
  const { data: blitzRows } = await sb
    .from("blitz_badges")
    .select("rank, events!inner(starts_at)")
    .eq("wallet", wallet)
    .order("event_id", { ascending: false });
  for (const b of blitzRows ?? []) {
    const at = new Date((b.events as unknown as { starts_at: string }).starts_at);
    badges.push(`Blitz of ${at.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })} · #${b.rank}`);
  }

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

  // rule 12: is my Banner sealed this season?
  const setup = p.faction_id ? await loadSeasonSetup(sb).catch(() => null) : null;
  // rule 12: the fortresses of the last season over that I may name
  const fortresses: MeResponse["fortresses"] = [];
  const { data: last } = await sb.from("seasons").select("id, number").eq("status", "ended").gt("number", 0).order("number", { ascending: false }).limit(1).maybeSingle();
  if (last) {
    const { data: namers } = await sb.rpc("fortress_namers", { p_season: last.id });
    const mine = ((namers ?? []) as { x: number; y: number; wallet: string }[]).filter((n) => n.wallet === wallet);
    if (mine.length) {
      const { data: names } = await sb.from("fortress_names").select("x, y, name, status").eq("season_id", last.id);
      for (const n of mine) {
        const named = (names ?? []).find((f) => f.x === n.x && f.y === n.y);
        fortresses.push({ cell: n.y * GRID_W + n.x, season: last.number, name: named?.name ?? null, status: named?.status ?? null });
      }
    }
  }
  const bannerSealed = !!setup?.open && !!p.faction_id && !setup.open.includes(p.faction_id as FactionId);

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
    bestTake,
    bannerSealed,
    fortresses,
  };
  return NextResponse.json(me, { headers: { "Cache-Control": "no-store" } });
}
