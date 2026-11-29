import { NextResponse } from "next/server";
import { CHRONICLE_PAGE_LINES } from "@config/game";
import { getServerReadSupabase } from "@/lib/supabase/client";
import { loadMonkEntries } from "@/lib/game/monkServer";
import { monkLine } from "@/lib/game/monk";

export const dynamic = "force-dynamic";

/** GET /api/chronicle?limit=3 — the Monk's latest lines (newest first), written from real data only. */
export async function GET(req: Request) {
  const sb = getServerReadSupabase();
  if (!sb) return NextResponse.json({ lines: [] });
  const asked = Number(new URL(req.url).searchParams.get("limit") ?? CHRONICLE_PAGE_LINES);
  const limit = Number.isInteger(asked) ? Math.min(Math.max(asked, 1), CHRONICLE_PAGE_LINES) : CHRONICLE_PAGE_LINES;
  try {
    const entries = await loadMonkEntries(sb, limit);
    return NextResponse.json(
      { lines: entries.map((e) => ({ hour: e.hour, text: monkLine(e.facts) })) },
      { headers: { "Cache-Control": "public, max-age=60" } },
    );
  } catch (e) {
    console.error("GET /api/chronicle failed", e);
    return NextResponse.json({ lines: [] }, { status: 502 });
  }
}
