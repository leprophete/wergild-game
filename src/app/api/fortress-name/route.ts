import { NextResponse } from "next/server";
import { z } from "zod";
import { ACTIONS_PER_MINUTE, GRID_W } from "@config/game";
import { getSessionWallet } from "@/lib/auth/session";
import { rateLimit } from "@/lib/http/rateLimit";
import { cleanFortressName, fortressNameProblem, FORTRESS_NAME_MAX } from "@/lib/game/names";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { parseJson } from "@/lib/validation";

const schema = z.object({ cellId: z.number().int().min(0).max(48 * 30 - 1), name: z.string().max(FORTRESS_NAME_MAX * 3) }).strict();

const REFUSALS: Record<string, string> = {
  no_fortress_to_name: "No season is over yet.",
  not_your_fortress: "Only the one who won the most Renown on this fortress may name it.",
  invalid_fortress_name: `A name of 3 to ${FORTRESS_NAME_MAX} letters, spaces, apostrophes or hyphens.`,
  already_named: "This fortress already bears its name.",
};

/** POST /api/fortress-name { cellId, name } — the fortress's namer proposes its name (rule 12); the admin approves it. */
export async function POST(req: Request) {
  const body = await parseJson(req, schema);
  if (!body) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const wallet = await getSessionWallet();
  if (!wallet) return NextResponse.json({ error: "not_signed_in" }, { status: 401 });
  const limited = await rateLimit(`act:${wallet}`, ACTIONS_PER_MINUTE, 60);
  if (limited) return limited;
  const problem = fortressNameProblem(body.name);
  if (problem) return NextResponse.json({ error: "invalid_fortress_name", message: problem }, { status: 409 });

  const { error } = await getAdminSupabase().rpc("propose_fortress_name", {
    p_wallet: wallet,
    p_x: body.cellId % GRID_W,
    p_y: Math.floor(body.cellId / GRID_W),
    p_name: cleanFortressName(body.name),
  });
  if (error) {
    const message = REFUSALS[error.message];
    if (message) return NextResponse.json({ error: error.message, message }, { status: 409 });
    console.error("fortress name failed", error);
    return NextResponse.json({ error: "server_error", message: "Something went wrong. Try again." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
