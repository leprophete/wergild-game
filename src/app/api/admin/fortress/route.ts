import { NextResponse } from "next/server";
import { z } from "zod";
import { GRID_W } from "@config/game";
import { adminError, requireAdmin, sameOrigin } from "@/lib/auth/admin";
import type { FortressNameRow } from "@/lib/game/admin";
import { fortressNameProblem } from "@/lib/game/names";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { parseJson } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** GET /api/admin/fortress — the fortress names proposed since the last knell. Admin wallet only. */
export async function GET() {
  const auth = await requireAdmin();
  if ("response" in auth) return auth.response;
  const { data, error } = await getAdminSupabase()
    .from("fortress_names")
    .select("season_id, x, y, wallet, name, status, proposed_at, seasons!inner(number)")
    .order("proposed_at", { ascending: false })
    .limit(100);
  if (error) return adminError(error);
  const names: FortressNameRow[] = (data ?? []).map((r) => ({
    seasonId: Number(r.season_id),
    season: (r.seasons as unknown as { number: number }).number,
    cell: r.y * GRID_W + r.x,
    wallet: r.wallet,
    name: r.name,
    status: r.status,
    proposedAt: Date.parse(r.proposed_at),
    flag: fortressNameProblem(r.name),
  }));
  return NextResponse.json({ names }, { headers: { "Cache-Control": "no-store" } });
}

const schema = z
  .object({ seasonId: z.number().int().positive(), cell: z.number().int().min(0).max(48 * 30 - 1), approve: z.boolean() })
  .strict();

/** POST /api/admin/fortress — approve or refuse a proposed fortress name. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const auth = await requireAdmin();
  if ("response" in auth) return auth.response;
  const body = await parseJson(req, schema);
  if (!body) return NextResponse.json({ error: "invalid_request", message: "Invalid request." }, { status: 400 });
  const { error } = await getAdminSupabase().rpc("admin_decide_fortress_name", {
    p_season: body.seasonId,
    p_x: body.cell % GRID_W,
    p_y: Math.floor(body.cell / GRID_W),
    p_approve: body.approve,
  });
  if (error) return adminError(error);
  console.info(`admin ${auth.wallet}: fortress name ${body.approve ? "approved" : "refused"}`, body);
  return NextResponse.json({ ok: true });
}
