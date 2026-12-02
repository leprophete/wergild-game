import { NextResponse } from "next/server";
import { ACTIONS_PER_MINUTE, GRID_W, HORN_COOLDOWN_HOURS, HORN_RALLY_MIN, HORN_RALLY_PCT } from "@config/game";
import { getSessionWallet } from "@/lib/auth/session";
import { rateLimit } from "@/lib/http/rateLimit";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { hornSchema, parseJson } from "@/lib/validation";

const REFUSALS: Record<string, string> = {
  not_king: "Only the King of your Banner may sound the war horn.",
  horn_cooldown: `Your Banner's horn has sounded in the last ${HORN_COOLDOWN_HOURS} hours.`,
  no_horns: "This season is fought without war horns.",
  river: "Water cannot be held.",
  impregnable: "No horn sounds over a Capital.",
  banner_sealed: "Your Banner is sealed this season.",
  no_banner: "Swear your oath to a Banner first.",
  excluded_wallet: "This wallet cannot take part in the war.",
  no_active_season: "No season is running.",
  unknown_cell: "Unknown cell.",
  unknown_player: "Sign in again.",
};

/** POST /api/horn { cellId } — the King sounds the war horn over a cell (rule 12, with powers). */
export async function POST(req: Request) {
  const body = await parseJson(req, hornSchema);
  if (!body) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const wallet = await getSessionWallet();
  if (!wallet) return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  const limited = await rateLimit(`act:${wallet}`, ACTIONS_PER_MINUTE, 60);
  if (limited) return limited;

  const { data, error } = await getAdminSupabase().rpc("blow_war_horn", {
    p_wallet: wallet,
    p_x: body.cellId % GRID_W,
    p_y: Math.floor(body.cellId / GRID_W),
    p_cooldown_hours: HORN_COOLDOWN_HOURS,
    p_rally_min: HORN_RALLY_MIN,
    p_rally_pct: HORN_RALLY_PCT,
  });
  if (error) {
    const message = REFUSALS[error.message];
    if (message) return NextResponse.json({ error: error.message, message }, { status: error.message === "unknown_player" ? 401 : 409 });
    console.error("horn failed", error);
    return NextResponse.json({ error: "server_error", message: "Something went wrong. Try again." }, { status: 500 });
  }
  const row = Array.isArray(data) ? data[0] : data;
  return NextResponse.json({ ok: true, needed: row?.needed ?? null });
}
