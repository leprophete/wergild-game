import { NextResponse, type NextRequest } from "next/server";
import { veil } from "@/lib/map/remote";
import { GRID_H, GRID_W } from "@config/game";
import { FACTION_IDS, type FactionId } from "@/lib/factions";
import { supabaseConfigured } from "@/lib/supabase/client";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** A wallet shortened for display ("Ab3x…9xQ"): the battle panel never shows full addresses. */
const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-3)}`;

export interface BattleHolders {
  /** per Banner: its three largest holders on these cells, largest first */
  top: Partial<Record<FactionId, { wallet: string; force: number }[]>>;
}

/**
 * GET /api/battle?cells=12,13,60 — read only. The three largest holders of each Banner over a
 * battle's cells (local cell ids, y * 48 + x; 60 at most). Wallets are shortened. The force per
 * Banner and per cell is already public (GET /api/map); this adds who holds the most of it.
 */
export async function GET(req: NextRequest) {
  if (!supabaseConfigured) return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
  const ids = [...new Set((req.nextUrl.searchParams.get("cells") ?? "").split(",").map(Number))].filter(
    (n) => Number.isInteger(n) && n >= 0 && n < GRID_W * GRID_H,
  );
  if (!ids.length || ids.length > 60) return NextResponse.json({ error: "bad_cells" }, { status: 400 });
  try {
    const sb = getAdminSupabase();
    const { data: season, error: sErr } = await sb.from("seasons").select("id, powers").eq("status", "active").maybeSingle();
    if (sErr) throw sErr;
    if (!season) return NextResponse.json({ top: {} } satisfies BattleHolders);
    const ys = [...new Set(ids.map((i) => Math.floor(i / GRID_W)))];
    const { data: cells, error: cErr } = await sb.from("cells").select("id, x, y").eq("season_id", season.id).in("y", ys);
    if (cErr) throw cErr;
    const want = new Set(ids);
    const global = (cells ?? []).filter((c) => want.has(c.y * GRID_W + c.x)).map((c) => c.id);
    if (!global.length) return NextResponse.json({ top: {} } satisfies BattleHolders);
    const { data: deps, error: dErr } = await sb
      .from("deployments")
      .select("wallet, force, players!inner(faction_id)")
      .eq("season_id", season.id)
      .in("cell_id", global);
    if (dErr) throw dErr;
    const sums = new Map<string, { faction: FactionId; force: number }>();
    for (const d of (deps ?? []) as unknown as { wallet: string; force: number; players: { faction_id: string | null } }[]) {
      const f = d.players?.faction_id as FactionId | null;
      if (!f || !FACTION_IDS.includes(f)) continue;
      const e = sums.get(d.wallet) ?? { faction: f, force: 0 };
      e.force += Number(d.force);
      sums.set(d.wallet, e);
    }
    const top: BattleHolders["top"] = {};
    for (const [wallet, { faction, force }] of [...sums.entries()].sort((a, b) => b[1].force - a[1].force)) {
      const list = (top[faction] ??= []);
      // rule 12: the Changelings' Veil
      if (list.length < 3) list.push({ wallet: short(wallet), force: veil(force, !!season.powers && faction === "changelings") });
    }
    return NextResponse.json({ top } satisfies BattleHolders, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("GET /api/battle failed", e);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
