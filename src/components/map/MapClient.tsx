"use client";

import { seasonLabel, shownSeason } from "@/lib/season";
import { HORN_COOLDOWN_HOURS, HORN_RALLY_MINUTES, TOKEN_DECIMALS } from "@config/game";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FACTIONS, FACTION_BY_ID, FACTION_IDS, type FactionId } from "@/lib/factions";
import { STATIC_CELLS, cellLabel } from "@/lib/map/layout";
import { generateFakeWorld } from "@/lib/map/fakeState";
import { applyDeploy, applyWithdraw } from "@/lib/map/demoActions";
import { warMove } from "@/lib/map/demoWar";
import { computeAdvances, computeBattles } from "@/lib/map/battles";
import { BattlePanel } from "./BattlePanel";
import { payloadToCells } from "@/lib/map/remote";
import { setVeiled } from "@/lib/map/veil";
import type { Bounty } from "@/lib/game/score";
import { useLiveMap } from "@/lib/map/useLiveMap";
import WarStrip from "./WarStrip";
import WarTutorial, { HowTheWarWorks } from "./WarTutorial";
import { hornReadyAt, hornState, playerForce, type CellState, type FeedEntry, type GameEvent, type PlayerState, type WarHorn } from "@/lib/map/state";
import { filterMatches, type MapFilter, type MapMode } from "@/lib/map/render";
import { supabaseConfigured } from "@/lib/supabase/client";
import MapCanvas, { type FrameBox, type MapApi } from "./MapCanvas";
import { MapTools } from "./MapTools";
import { MapIlluminations } from "./Illuminations";
import { FRAME_RECT, FRAMED_EXTENT, FRAMED_EXTENT_RIDER, MAP_RATIO, MAP_RATIO_RIDER, RIDER_RECT } from "@/lib/map/illuminations";
import { Chronicle, buildChronicle, type Capture } from "./Chronicle";
import { CaptureDialog } from "./CaptureDialog";
import { WarReportDialog, cellsHeldBy, demoBestTake } from "./WarReport";
import { GuideCard, canDeployOn, deployTargets, useFirstDeployGuide } from "./Guide";
import { play } from "@/lib/sound";
import { MiniBanners, TopBar } from "./TopBar";
import { WarCouncil } from "./WarCouncil";
import { MonkBox } from "./MonkBox";
import { DemoBanner } from "./DemoBanner";
import { CellPanel, ChooseBannerCard, HomelandCard, MyArmy, SpectatorCard } from "./SidePanel";
import { useSession } from "@/components/wallet/SessionProvider";
import { WarFeed } from "./ActivityFeed";
import { MapFilters } from "./MapFilters";
import { MapRibbonTabs, MapRibbons } from "./MapRibbons";
import { KnellOverlay, useKnell } from "./KnellOverlay";
import { signalMapReady } from "./MapLoader";
import { Divider, MapFrame } from "@/components/Ornaments";
import Link from "next/link";


interface World {
  mode: "live" | "demo";
  cells: CellState[];
  events: GameEvent[];
  feed: FeedEntry[];
  season: { number: number; name: string; startsAt: number; endsAt: number; open?: FactionId[] | null; terrain?: boolean; powers?: boolean };
  scores: Record<FactionId, number>;
  lastHour: Record<FactionId, number>;
  /** cells taken while this page is open (newest first): the Chronicle */
  captures: Capture[];
  /** the last scored hours (newest first): the Chronicle */
  hours: [number, number[]][];
  /** null = spectator (wallet connection arrives in step 3) */
  player: PlayerState | null;
  /** live only: latest capture time in the season (the war strip) */
  lastBattleAt?: number | null;
  /** live only: cells taken in the last hour, read from the server (war mode: arrows, replay) */
  recent?: Capture[];
  /** no season running: the demo season's final map, read only (no account, no action) */
  frozen?: boolean;
  /** rule 12 (powers): the Kings' bounties of this hour */
  bounties?: Bounty[];
  /** rule 12 (powers): war horns sounded lately, or still doubling */
  horns?: WarHorn[];
  /** rule 12: the names fortresses bear (local cell id → name) */
  fortressNames?: Record<number, string>;
}

/** Live data from Supabase; demo data when Supabase isn't configured or with ?demo in the URL. */
function useWorld() {
  const [demo] = useState(
    () => !supabaseConfigured || (typeof window !== "undefined" && new URLSearchParams(location.search).has("demo")),
  );
  const { payload, status } = useLiveMap(!demo);
  const [world, setWorld] = useState<World | null>(null);
  const prevOwners = useRef<(FactionId | null)[] | null>(null);

  useEffect(() => {
    if (!demo) return;
    const now = Date.now();
    const fake = generateFakeWorld(now);
    const hour = Math.floor(now / 3_600_000) * 3_600_000;
    setWorld({
      mode: "demo",
      ...fake,
      captures: [
        { at: now - 2 * 60_000, faction: "goblins", cell: 9 * 48 + 17 },
        { at: now - 15 * 60_000, faction: "wretches", cell: 19 * 48 + 36 },
        { at: now - 41 * 60_000, faction: "unburied", cell: 9 * 48 + 37 },
      ],
      hours: [1, 2, 3, 4].map((k) => [hour - k * 3_600_000, FACTIONS.map((f) => Math.max(0, fake.lastHour[f.id] - k * 3))]),
      // the demo plays with rule 12 on: terrain, and a bounty on each Banner's strongest held cell
      season: { ...fake.season, terrain: true, powers: true },
      bounties: FACTIONS.flatMap((f) => {
        const best = fake.cells
          .filter((c) => c.owner === f.id && !STATIC_CELLS[c.id].baseOf)
          .reduce<CellState | null>((b, c) => ((c.forces[f.id] ?? 0) > (b?.forces[f.id] ?? 0) ? c : b), null);
        return best ? [{ cell: best.id, faction: f.id }] : [];
      }),
      // and one war horn calling the Goblins to the Dwarf Forge, sounded 12 minutes ago
      horns: [{ cell: 9 * 48 + 17, faction: "goblins", needed: 5, rallied: 3, blownAt: now - 12 * 60_000, from: null, until: null }],
      // and a fortress named by its holder in an earlier season
      fortressNames: { [12 * 48 + 16]: "The Red Bastion" },
    });
  }, [demo]);

  // /map?demo&war: bot Banners fight on the demo map (a move every ~2 s, an "hour" every 20 s)
  useEffect(() => {
    if (!demo || !new URLSearchParams(location.search).has("war")) return;
    const fight = setInterval(() => {
      setWorld((w) => {
        if (!w) return w;
        const m = warMove(w.cells);
        if (!m) return w;
        const at = Date.now();
        const name = FACTION_BY_ID[m.faction].name;
        const text = m.took
          ? m.from
            ? `${name} took ${cellLabel(m.cell)} from ${FACTION_BY_ID[m.from].name}`
            : `${name} took ${cellLabel(m.cell)}`
          : `${name} march on ${cellLabel(m.cell)}`;
        if (m.took) play("drum");
        return {
          ...w,
          cells: m.cells,
          feed: [{ id: `w${at}`, at, text }, ...w.feed].slice(0, 20),
          captures: m.took ? [{ at, faction: m.faction, cell: m.cell, from: m.from }, ...w.captures].slice(0, 20) : w.captures,
          lastBattleAt: at,
        };
      });
    }, 1800);
    const hour = setInterval(() => {
      setWorld((w) => {
        if (!w) return w;
        const gained = Object.fromEntries(FACTIONS.map((f) => [f.id, 0])) as Record<FactionId, number>;
        for (const c of w.cells)
          if (c.owner && !STATIC_CELLS[c.id].baseOf) gained[c.owner] += STATIC_CELLS[c.id].kind === "bonus" ? 3 : 1;
        const scores = Object.fromEntries(FACTIONS.map((f) => [f.id, w.scores[f.id] + gained[f.id]])) as Record<FactionId, number>;
        return { ...w, scores, lastHour: gained, hours: [[Date.now(), FACTIONS.map((f) => gained[f.id])], ...w.hours].slice(0, 12) as World["hours"] };
      });
    }, 20_000);
    return () => {
      clearInterval(fight);
      clearInterval(hour);
    };
  }, [demo]);

  useEffect(() => {
    if (demo || !payload) return;
    const cells = payloadToCells(payload);
    setVeiled((payload.veiled ?? []).map((i) => FACTION_IDS[i]));
    // activity feed: what changed hands since the last snapshot
    const fresh: FeedEntry[] = [];
    const taken: Capture[] = [];
    const prev = prevOwners.current;
    if (prev) {
      for (const c of cells) {
        if (prev[c.id] === c.owner) continue;
        const at = Date.now();
        if (c.owner) taken.push({ at, faction: c.owner, cell: c.id, from: prev[c.id] });
        fresh.push({
          id: `${at}-${c.id}`,
          at,
          text: c.owner ? `${FACTION_BY_ID[c.owner].name} took ${cellLabel(c.id)}` : `${cellLabel(c.id)} fell silent`,
        });
      }
    }
    if (fresh.some((e) => e.text.includes(" took "))) play("drum");
    prevOwners.current = cells.map((c) => c.owner);
    setWorld((w) => ({
      mode: "live",
      cells,
      events: payload.events,
      feed: [...fresh.slice(0, 6), ...(w?.mode === "live" ? w.feed : [])].slice(0, 20),
      season: payload.season,
      scores: payload.scores,
      lastHour: payload.lastHour,
      captures: [...taken, ...(w?.mode === "live" ? w.captures : [])].slice(0, 20),
      hours: payload.hours ?? [],
      player: null,
      lastBattleAt: payload.lastBattleAt ?? null,
      recent: (payload.recent ?? []).map(([cell, f, at]) => ({ at, faction: FACTION_IDS[f], cell })),
      frozen: !!payload.frozen,
      bounties: (payload.bounties ?? []).map(([cell, f]) => ({ cell, faction: FACTION_IDS[f] })),
      horns: payload.horns ?? [],
      fortressNames: Object.fromEntries(payload.fortressNames ?? []),
    }));
  }, [demo, payload]);

  return { world, setWorld, status: demo ? ("demo" as const) : status };
}

export interface ScoreTick {
  at: number;
  /** points won by each Banner at this hour */
  gains: Partial<Record<FactionId, number>>;
  /** the cells that scored: held by those Banners, base camps excepted (they score nothing) */
  cells: number[];
}

/**
 * The hourly score, seen from the browser: when a Banner's points go up (a new score_ticks row,
 * every full hour UTC), its cells shine, "+N" rises over its banner, and the bell rings once.
 */
function useScoreTick(world: World | null): ScoreTick | null {
  const [tick, setTick] = useState<ScoreTick | null>(null);
  const prev = useRef<{ season: number; scores: Record<FactionId, number> } | null>(null);
  const scores = world?.scores;
  useEffect(() => {
    if (!world || !scores) return;
    const before = prev.current;
    prev.current = { season: world.season.number, scores };
    if (!before || before.season !== world.season.number) return;
    const gains: Partial<Record<FactionId, number>> = {};
    for (const f of FACTIONS) {
      const d = scores[f.id] - (before.scores[f.id] ?? 0);
      if (d > 0) gains[f.id] = d;
    }
    if (!Object.keys(gains).length) return;
    const cells = world.cells.filter((c) => c.owner && gains[c.owner] && !STATIC_CELLS[c.id].baseOf).map((c) => c.id);
    setTick({ at: Date.now(), gains, cells });
    play("bell");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scores]);
  // dev: replay a score tick with the current territory (window.__wgScoreTick())
  useEffect(() => {
    if (process.env.NODE_ENV === "production" || !world) return;
    (window as unknown as { __wgScoreTick: () => void }).__wgScoreTick = () => {
      const gains: Partial<Record<FactionId, number>> = {};
      const cells: number[] = [];
      for (const c of world.cells)
        if (c.owner && !STATIC_CELLS[c.id].baseOf) {
          gains[c.owner] = (gains[c.owner] ?? 0) + (STATIC_CELLS[c.id].kind === "bonus" ? 3 : 1);
          cells.push(c.id);
        }
      setTick({ at: Date.now(), gains, cells });
      play("bell");
    };
  }, [world]);
  return tick;
}

/** Demo map: the Champion can be previewed at any rank (?tokens=250000, ?king). Dev only. */
function demoPlayer(p: PlayerState): PlayerState {
  if (typeof window === "undefined" || process.env.NODE_ENV === "production") return p;
  const q = new URLSearchParams(location.search);
  const t = Number(q.get("tokens"));
  return { ...p, tokens: q.has("tokens") && Number.isFinite(t) ? t : p.tokens, king: q.has("king") || p.king };
}

export default function MapClient() {
  const router = useRouter();
  const { world, setWorld, status } = useWorld();
  const { knell, close: closeKnell } = useKnell(world?.mode === "live" ? world.season.number : null);
  const scoreTick = useScoreTick(world);
  // dev: swap the first two Banners' scores (the banners trade places): window.__wgSwapLead()
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    (window as unknown as { __wgSwapLead: () => void }).__wgSwapLead = () =>
      setWorld((w) => {
        if (!w) return w;
        const r = [...FACTIONS].sort((a, b) => w.scores[b.id] - w.scores[a.id]);
        return { ...w, scores: { ...w.scores, [r[0].id]: w.scores[r[1].id], [r[1].id]: w.scores[r[0].id] } };
      });
  }, [setWorld]);
  const session = useSession();
  const [selected, setSelected] = useState<number | null>(null);
  const [filter, setFilter] = useState<MapFilter>("all");
  // the Art / War switch: War by default once a wallet is connected, Art for visitors; the
  // player's own choice is kept in this browser
  const [modePick, setModePick] = useState<MapMode | null>(() => {
    if (typeof window === "undefined") return null;
    const v = localStorage.getItem("wg_map_mode");
    return v === "art" || v === "war" ? v : null;
  });
  const mapMode: MapMode = modePick ?? (session.status === "signed-in" ? "war" : "art");
  const pickMode = (m: MapMode) => {
    setModePick(m);
    try {
      localStorage.setItem("wg_map_mode", m);
    } catch {}
  };
  const [drawerOpen, setDrawerOpen] = useState(false);
  // the frozen demo map is read from the server but is not the live war: no account, no action
  const frozen = !!world?.frozen;
  const live = world?.mode === "live" && !frozen;
  const account = live && session.status === "signed-in" ? session.me : null;

  // Every live map update may concern me too (a sale trimmed by the webhook, an action from
  // another tab): re-read my army alongside. /api/me re-reads the chain at most once a minute.
  const { refresh: refreshMe, status: sessionStatus } = session;
  const mapVersion = live ? world?.cells : null;
  useEffect(() => {
    if (mapVersion && sessionStatus === "signed-in") void refreshMe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapVersion]);

  // Live: my soldiers come from GET /api/me, laid over the public map.
  const cells = useMemo(() => {
    if (!world || !live || !account) return world?.cells ?? [];
    const mine = new Map(account.deployments.map((d) => [d.cell, d]));
    if (mine.size === 0) return world.cells;
    return world.cells.map((c) => {
      const d = mine.get(c.id);
      return d ? { ...c, mine: d.force, wetUntil: d.lockedUntil > Date.now() ? d.lockedUntil : null } : c;
    });
  }, [world, live, account]);

  const me: PlayerState | null = !world
    ? null
    : live
      ? account?.faction
        ? {
            wallet: account.wallet,
            faction: account.faction,
            soldiers: account.soldiers,
            ageDays: account.ageDays,
            tokens: Number(BigInt(account.balance) / BigInt(10) ** BigInt(TOKEN_DECIMALS)),
            king: account.king,
            excluded: account.excluded,
            renown: account.renown,
            forageRenown: account.forageRenown,
            bestTake: account.bestTake,
          }
        : null
      : world.player && demoPlayer(world.player);
  const deployed = useMemo(() => cells.reduce((s, c) => s + c.mine, 0), [cells]);
  const filterCount = useMemo(
    () => (filter === "all" ? 0 : filterMatches(cells, world?.events ?? [], filter, Date.now()).length),
    [cells, world?.events, filter],
  );
  const reserve = me ? playerForce(me) - deployed : 0;

  // the guided first deployment: once, for a sworn player with soldiers who never deployed
  // (development only: /map?demo&guide previews the guide on the demo map)
  const [previewGuide] = useState(
    () => process.env.NODE_ENV !== "production" && typeof window !== "undefined" && new URLSearchParams(location.search).has("guide"),
  );
  const demoGuide = previewGuide && world?.mode === "demo";
  const guideEligible = !!((live && account?.faction) || demoGuide) && !!me && reserve > 0;
  const hasDeployed = demoGuide ? false : !!account && account.deployments.length > 0;
  const targets = useMemo(
    () => (guideEligible && !hasDeployed && me ? deployTargets(cells, me.faction) : []),
    [guideEligible, hasDeployed, cells, me?.faction], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const guide = useFirstDeployGuide(
    guideEligible,
    hasDeployed,
    selected !== null && !!me && targets.length > 0 && canDeployOn(cells, me.faction, selected),
  );

  // the capture for X
  const [mapApi, setMapApi] = useState<MapApi | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [reporting, setReporting] = useState(false);

  // full screen (the ⤢ button): the map takes the whole screen, the panel is a drawer on the right
  const [full, setFull] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  /** where the map frame stands in its box (CSS px): the panel, tabs and zoom seals line up with it */
  const [frameBox, setFrameBox] = useState<FrameBox | null>(null);
  const phone = usePhone();
  const toggleFilter = (f: Exclude<MapFilter, "all">) => setFilter((cur) => (cur === f ? "all" : f));
  // a filter is on: a click beside the map (not on it, its ribbons or the panel), or Esc, clears it
  const mapBoxRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (filter === "all") return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t?.isConnected || mapBoxRef.current?.contains(t)) return;
      if (t.closest('[aria-label="Map filters"], aside, [role="dialog"]')) return;
      setFilter("all");
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFilter("all");
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [filter]);
  // a cell was picked: the panel (it scrolls inside, beside the map) brings it into view
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = scrollRef.current;
    const sec = box?.querySelector<HTMLElement>("[data-cell-panel]");
    if (!box || !sec || selected === null || box.scrollHeight <= box.clientHeight) return;
    box.scrollTo({ top: sec.offsetTop - 8, behavior: "smooth" });
  }, [selected]);
  const toggleFull = useCallback(() => {
    setFull((f) => {
      const next = !f;
      if (next) document.documentElement.requestFullscreen?.().catch(() => {});
      else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      return next;
    });
    setPanelOpen(false);
  }, []);
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFull(false);
    // leaving the browser's full screen (Esc, F11) leaves ours too
    const onFs = () => !document.fullscreenElement && setFull(false);
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFs);
      document.body.style.overflow = "";
    };
  }, [full]);
  // the box changed size: show the whole map again
  useEffect(() => {
    const id = requestAnimationFrame(() => mapApi?.fit());
    return () => cancelAnimationFrame(id);
  }, [full, mapApi]);

  // the hunting horn when an event begins while the map is open
  const events = world?.events;
  useEffect(() => {
    if (!events?.length) return;
    const opened = Date.now();
    const sounded = new Set<string>();
    const timer = setInterval(() => {
      const now = Date.now();
      for (const e of events) {
        if (e.startsAt > opened && e.startsAt <= now && !sounded.has(e.id)) {
          sounded.add(e.id);
          play("horn");
        }
      }
    }, 15_000);
    return () => clearInterval(timer);
  }, [events]);

  // Move: after choosing an amount, the next tap on the map picks the destination.
  const [moveFrom, setMoveFrom] = useState<{ cell: number; amount: number } | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const moveRef = useRef(moveFrom);
  moveRef.current = moveFrom;

  const post = useCallback(
    async (path: string, body: object): Promise<string | null> => {
      try {
        const r = await fetch(path, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) return j.message ?? "The order was refused.";
        await session.refresh(); // my soldiers and reserve; the map itself updates through Realtime
        return null;
      } catch {
        return "The messenger was lost. Check your connection.";
      }
    },
    [session],
  );

  const select = useCallback(
    (id: number | null) => {
      const m = moveRef.current;
      if (m && id !== null && id !== m.cell) {
        setMoveError(null);
        void post("/api/move", { fromCellId: m.cell, toCellId: id, amount: m.amount }).then((err) => {
          if (err) setMoveError(err);
          else {
            setMoveFrom(null);
            setSelected(id);
          }
        });
        return;
      }
      setSelected(id);
      setBattleId(null);
      if (id !== null) setDrawerOpen(true);
    },
    [post],
  );

  // --- war mode: battles, advances, the hour's replay ------------------------
  const war = mapMode === "war";
  const battles = useMemo(() => (war ? computeBattles(cells) : []), [war, cells]);
  // the cells taken in the last hour: the server's list (live; the previous owner when this page
  // saw it change) or the ones taken while the demo runs
  const taken = useMemo(() => {
    if (!world) return [];
    const since = Date.now() - 3_600_000;
    const seen = world.captures.filter((c) => c.at > since);
    if (world.mode !== "live") return seen;
    return (world.recent ?? []).map((r) => ({ ...r, from: seen.find((c) => c.cell === r.cell)?.from }));
  }, [world]);
  const advances = useMemo(() => (war ? computeAdvances(cells, taken) : []), [war, cells, taken]);
  const [battleId, setBattleId] = useState<number | null>(null);
  const battle = battles.find((b) => b.id === battleId) ?? null;
  // the map as it stood about an hour ago (or when the page opened): the battles' change over 1 h
  const history = useRef<{ at: number; cells: CellState[] }[]>([]);
  useEffect(() => {
    if (!world) return;
    const now = Date.now();
    const h = history.current;
    if (h[h.length - 1]?.cells !== world.cells) h.push({ at: now, cells: world.cells });
    while (h.length > 2 && h[1].at <= now - 3_600_000) h.shift();
  }, [world]);
  const before = () => {
    const h = history.current;
    const cut = Date.now() - 3_600_000;
    return [...h].reverse().find((s) => s.at <= cut) ?? h[0] ?? null;
  };

  // "Replay the knell": the hour's changes again in 5 s, one cell after another
  const [replay, setReplay] = useState<CellState[] | null>(null);
  const replayTimers = useRef<number[]>([]);
  useEffect(() => () => replayTimers.current.forEach(clearTimeout), []);
  const startReplay = () => {
    if (replay || !taken.length) return;
    const changes = [...taken].sort((a, b) => a.at - b.at);
    const start = cells.map((c) => c);
    const firstFrom = new Map<number, FactionId | null>();
    for (const ch of changes) if (!firstFrom.has(ch.cell)) firstFrom.set(ch.cell, ch.from ?? null);
    for (const [id, from] of firstFrom) start[id] = { ...start[id], owner: from };
    setReplay(start);
    play("knell");
    const step = 4400 / changes.length;
    changes.forEach((ch, i) =>
      replayTimers.current.push(
        window.setTimeout(() => setReplay((r) => r && r.map((c) => (c.id === ch.cell ? { ...c, owner: ch.faction } : c))), 500 + i * step),
      ),
    );
    replayTimers.current.push(window.setTimeout(() => setReplay(null), 5400));
  };

  if (!world) {
    // the map cannot load: let the loading screen go and show why
    if (status === "offline" || status === "no-season") queueMicrotask(signalMapReady);
    const msg =
      status === "offline"
        ? "The map could not be reached. Retrying…"
        : status === "no-season"
          ? "No season is running. The Banners rest."
          : "Unrolling the map…";
    return (
      <div className="flex h-dvh flex-col bg-charcoal">
        {status === "no-season" && <WarStrip season={null} data={null} />}
        <div className="grid flex-1 place-items-center font-book text-lg italic text-parchment/70">{msg}</div>
      </div>
    );
  }

  const feedPush = (text: string, took?: { faction: FactionId; cell: number }) =>
    setWorld(
      (w) =>
        w && {
          ...w,
          feed: [{ id: `l${Date.now()}`, at: Date.now(), text }, ...w.feed].slice(0, 20),
          captures: took ? [{ at: Date.now(), ...took }, ...w.captures].slice(0, 20) : w.captures,
        },
    );

  // Live: the server decides (POST /api/deploy, /api/withdraw, /api/move). Demo: local simulation.
  const deploy = async (amount: number) => {
    if (selected === null || !me) return null;
    if (live) {
      const err = await post("/api/deploy", { cellId: selected, amount });
      if (!err) {
        mapApi?.stamp(selected, me.faction);
      }
      return err;
    }
    mapApi?.stamp(selected, me.faction);
    const { cells, took } = applyDeploy(world.cells, selected, me.faction, amount, Date.now());
    setWorld({ ...world, cells });
    if (took) feedPush(`${FACTION_BY_ID[took].name} took ${cellLabel(selected)}`, { faction: took, cell: selected });
    return null;
  };
  // the King sounds the war horn over the selected cell (rule 12, with powers)
  const soundHorn = async () => {
    if (selected === null || !me) return null;
    if (live) return post("/api/horn", { cellId: selected });
    setWorld({ ...world, horns: [...(world.horns ?? []), { cell: selected, faction: me.faction, needed: 5, rallied: 0, blownAt: Date.now(), from: null, until: null }] });
    feedPush(`The war horn of ${FACTION_BY_ID[me.faction].name} sounds over ${cellLabel(selected)}`);
    return null;
  };
  const withdraw = async (amount: number) => {
    if (selected === null || !me) return null;
    if (live) return post("/api/withdraw", { cellId: selected, amount });
    const { cells, lostTo } = applyWithdraw(world.cells, selected, me.faction, amount);
    setWorld({ ...world, cells });
    if (lostTo !== undefined)
      feedPush(
        lostTo ? `${FACTION_BY_ID[lostTo].name} took ${cellLabel(selected)}` : `${cellLabel(selected)} fell silent`,
        lostTo ? { faction: lostTo, cell: selected } : undefined,
      );
    return null;
  };

  const battlePanel = battle ? (
    <BattlePanel battle={battle} before={before()} live={live} onClose={() => setBattleId(null)} />
  ) : null;
  const cellPanel =
    selected !== null ? (
      <CellPanel
        terrainOn={!!world.season.terrain}
        bounty={world.bounties?.find((b) => b.cell === selected)?.faction ?? null}
        fortressName={world.fortressNames?.[selected] ?? null}
        horns={(world.horns ?? []).filter((h) => h.cell === selected && hornState(h, Date.now(), HORN_RALLY_MINUTES) !== "spent")}
        horn={
          world.season.powers && me?.king && !frozen
            ? { readyAt: hornReadyAt(world.horns ?? [], me.faction, HORN_COOLDOWN_HOURS, Date.now()), onSound: soundHorn }
            : undefined
        }
        cells={cells}
        cellId={selected}
        player={me}
        reserve={reserve}
        events={world.events}
        onDeploy={deploy}
        onWithdraw={withdraw}
        onMove={live ? (amount) => (setMoveError(null), setMoveFrom({ cell: selected, amount }), setDrawerOpen(false)) : undefined}
        onClose={() => setSelected(null)}
      />
    ) : null;
  const season = shownSeason(world.season);
  const footnote =
    world.mode === "demo"
      ? "Demo data · generated locally."
      : frozen
        ? "Demo · the final map of the demo season, read only. Season I begins at launch."
      : `Live · ${seasonLabel(season.number)} · updates in real time${status === "offline" ? " (reconnecting…)" : ""}.`;
  const chronicle = buildChronicle({
    captures: world.captures,
    hours: world.hours,
    events: world.events,
    season,
    now: Date.now(),
  });
  const panel = (
    <>
      {me ? (
        <MyArmy player={me} deployed={deployed} onReport={() => setReporting(true)} />
      ) : account ? (
        <ChooseBannerCard soldiers={account.soldiers} />
      ) : (
        <SpectatorCard signedIn={session.status === "signed-in"} />
      )}
      <HowTheWarWorks className="mt-4 block" />
      {/* phones: the cell opens in its own sheet, over the map */}
      {(phone ? null : (battlePanel ?? cellPanel)) ?? (me ? <HomelandCard factionId={me.faction} /> : null)}
      <Chronicle entries={chronicle} />
    </>
  );
  // the Banner's private chat (signed-in, sworn players of the live war only), under the map
  const council = live && me ? <WarCouncil faction={me.faction} /> : null;
  const note = <p className="text-center text-[13px] italic text-parchment/40">{footnote}</p>;

  const sub = `${seasonLabel(season.number)} of $WERGILD · the war of the five Banners`;
  // what stands inside the frame (larger screens): the tabs top left, the capture top right, the
  // zoom seals bottom right, each a little inside the illuminated border
  // (the bands are ~8 % of the frame's height; the corners' flowers reach a little further)
  const fw = frameBox ? frameBox.right - frameBox.left : 0;
  const fh = frameBox ? frameBox.bottom - frameBox.top : 0;
  const frameVars = (
    frameBox
      ? {
          "--in-l": `${Math.round(frameBox.left + fw * 0.075)}px`,
          "--in-t": `${Math.round(frameBox.top + fh * 0.095)}px`,
          "--in-r": `calc(100% - ${Math.round(frameBox.right - fw * 0.07)}px)`,
          // the zoom seals clear the hare in the bottom-right corner
          "--in-rz": `calc(100% - ${Math.round(frameBox.right - fw * 0.105)}px)`,
          "--in-b": `calc(100% - ${Math.round(frameBox.bottom - fh * 0.12)}px)`,
        }
      : {}
  ) as React.CSSProperties;
  return (
    // Rows, nothing over another: the header, the banner bar (the ranking), the war strip, then the
    // map (left, as large as the window allows) and the side panel (right, never taller than the
    // map: it scrolls inside). Under 1280 px the panel goes under the map. Then the War Council.
    <div className="leather-bg relative flex min-h-dvh flex-col text-parchment">
      <div className="leather-vignette" aria-hidden />
      {frozen && <DemoBanner />}
      <TopBar season={season} />

      {/* row 2: the banner bar, which is the ranking (the full one: /ranking) */}
      <div className="relative z-[2] shrink-0">
        <div className="h-[124px] overflow-x-auto overflow-y-hidden [scrollbar-width:none] md:h-[150px] md:overflow-x-clip">
          <MiniBanners
            scores={world.scores}
            lastHour={world.lastHour}
            myFaction={me?.faction ?? null}
            open={world.season.open ?? null}
            onPick={() => router.push("/ranking")}
            gains={scoreTick ? { at: scoreTick.at, by: scoreTick.gains } : undefined}
          />
        </div>
        <Link
          href="/ranking"
          className="absolute bottom-1.5 right-3 font-book text-[14px] italic text-gold/85 underline-offset-4 hover:text-gold hover:underline max-md:static max-md:block max-md:pb-1 max-md:pr-3 max-md:text-right md:right-6"
        >
          Full ranking →
        </Link>
        {/* the capture for X (phones: beside the ribbons, under the map) */}
        <div className="absolute right-6 top-3 hidden md:block">
          <MapTools onCapture={() => setCapturing(true)} />
        </div>
      </div>

      {/* row 2½: the live war strip (real data only; the demo map has none) */}
      {/* once the war has begun: its live news, a quiet line above the map (real data only) */}
      {!full && live && <WarStrip season={season} data={{ cells: world.cells, lastBattleAt: world.lastBattleAt ?? null }} />}

      {/* row 3: the map and the side panel. Full screen: the map takes the whole screen, the
          panel becomes a drawer on the right. */}
      <div
        className={`relative flex flex-col md:px-3 md:pb-3 xl:grid xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start xl:gap-4 ${full ? "z-[70]" : "z-[1]"}`}
      >
        <div className={full ? "leather-bg fixed inset-0 z-50 flex p-4" : "flex min-w-0 justify-center md:pb-[92px]"}>
          {/* the map's box keeps the frame's ratio and takes its whole column: it is the game. Its
              height never passes the window's (minus a margin), so the whole frame fits on screen
              once scrolled to; the rows above it may scroll away on short windows */}
          <main
            ref={mapBoxRef}
            className={`relative min-w-0 max-md:overflow-hidden [--r:var(--r1)] min-[1200px]:[--r:var(--r2)] ${
              full ? "h-full w-full" : "h-[68dvh] w-full md:aspect-(--r) md:h-auto md:max-w-[calc((100dvh-28px)*var(--r))]"
            }`}
            style={{ "--r1": MAP_RATIO, "--r2": MAP_RATIO_RIDER, ...frameVars } as React.CSSProperties}
          >
            {/* the filters: fabric bookmarks hanging from the frame's foot, drawn before the canvas
                so the frame covers their tops (larger screens; phones have a row under the map) */}
            {!full && frameBox && !phone && (
              <MapRibbons frame={frameBox} value={filter} onToggle={toggleFilter} matches={filterCount} />
            )}
            <MapCanvas
              cells={replay ?? cells}
              myFaction={me?.faction ?? null}
              selectedId={selected}
              filter={filter}
              events={world.events}
              bounties={world.bounties}
              horns={world.horns}
              seasonTitle={season.name}
              seasonSub={sub}
              onSelect={select}
              onApi={setMapApi}
              overlay={<MapIlluminations title={season.name} sub={sub} />}
              extent={FRAMED_EXTENT}
              extentWide={FRAMED_EXTENT_RIDER}
              underlay={{ src: "/map/sea-surround.webp", rect: FRAME_RECT }}
              sheen={scoreTick ? { at: scoreTick.at, cells: scoreTick.cells } : undefined}
              fadeRect={RIDER_RECT}
              highlight={guide.step === "pick" || guide.step === "deploy" ? targets : undefined}
              onFrameRect={setFrameBox}
              mode={mapMode}
              battles={battles}
              advances={advances}
              selectedBattle={battleId}
              onBattle={(id) => {
                setBattleId(id);
                setSelected(null);
                setDrawerOpen(true);
              }}
            />
            {/* war mode: what the marks mean (bottom left, inside the frame) */}
            {war && (
              <ul className="map-slip absolute bottom-3 left-3 z-20 space-y-0.5 px-2.5 py-1.5 font-book text-[13px] leading-tight text-ink md:bottom-(--in-b,10px) md:left-(--in-l,10px)">
                <li className="flex items-center gap-2">
                  <span className="inline-block h-3 w-3 border-[1.5px] border-[#F2C94C] outline outline-1 outline-ink/60" /> Your cells
                </li>
                <li className="flex items-center gap-2">
                  <span className="inline-block h-3 w-3 bg-ink/10 outline outline-2 -outline-offset-2 outline-blood/80" /> Contested · attacker&apos;s edge
                </li>
                <li className="flex items-center gap-2">
                  <span className="inline-block h-[2px] w-4 bg-[#ffb347] shadow-[0_0_3px_2px_rgba(255,138,30,0.45)]" /> Front line
                </li>
                <li className="flex items-center gap-2">
                  <span className="battle-seal !h-3.5 !w-3.5" /> Battle · tap for details
                </li>
                <li className="flex items-center gap-2">
                  <span className="inline-block w-4 border-t-[3px] border-dashed border-ink/70" /> Advance · last hour
                </li>
              </ul>
            )}
            {/* the Art / War switch, top right inside the frame */}
            <div
              role="group"
              aria-label="Map style"
              className={`absolute z-20 flex ${full ? "right-4 top-4" : "right-3 top-3 md:right-(--in-r,10px) md:top-(--in-t,10px)"}`}
            >
              {taken.length > 0 && (
                <button
                  type="button"
                  onClick={startReplay}
                  disabled={!!replay}
                  className="map-slip mr-2 h-[30px] px-3 font-display text-[11px] tracking-[0.12em] text-blood hover:text-ink disabled:opacity-60"
                  title="The last hour's changes, again, in 5 seconds"
                >
                  {replay ? "THE KNELL…" : "REPLAY THE KNELL"}
                </button>
              )}
              {(["art", "war"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => pickMode(m)}
                  aria-pressed={mapMode === m}
                  className={`map-slip h-[30px] px-3 font-display text-[11px] tracking-[0.16em] ${
                    mapMode === m ? "text-blood" : "text-ink/55 hover:text-ink"
                  }`}
                >
                  {m === "art" ? "ART" : "WAR"}
                </button>
              ))}
            </div>
            {/* phones: the thin gilded frame instead of the illuminated one (no rider) */}
            <div className="md:hidden">
              <MapFrame />
            </div>
            {/* full screen only (the row above the map is gone): the filters and the panel, top left */}
            {full && (
              <div className="absolute left-(--in-l,10px) top-(--in-t,10px) z-20 flex items-center gap-2">
                <MapFilters value={filter} onToggle={toggleFilter} matches={filterCount} />
                <button
                  className="map-slip h-[30px] px-2.5 font-display text-[11px] tracking-[0.16em] text-ink/80 hover:text-ink"
                  onClick={() => setPanelOpen((o) => !o)}
                  aria-expanded={panelOpen}
                >
                  {panelOpen ? "CLOSE" : "PANEL"}
                </button>
              </div>
            )}
            <div className="absolute z-20 hidden flex-col gap-1.5 md:bottom-(--in-b,10px) md:right-(--in-rz,10px) md:flex">
              <ZoomButtons api={mapApi} full={full} onFull={toggleFull} />
            </div>
            {guide.step && !moveFrom && <GuideCard step={guide.step} cell={selected} onSkip={guide.finish} />}
            {moveFrom && (
              <div className="absolute inset-x-3 top-3 z-20 mx-auto flex max-w-md items-center gap-3 border border-ink/40 bg-[#e6d8b8] px-3 py-2 text-[15px] text-ink shadow-xl md:top-(--in-t,10px)">
                <span className="flex-1">
                  March <b className="font-semibold">{moveFrom.amount.toLocaleString("en-US")}</b> from {cellLabel(moveFrom.cell)}: tap
                  the destination.
                  {moveError && <span className="mt-0.5 block text-[14px] text-blood">{moveError}</span>}
                </span>
                <button onClick={() => setMoveFrom(null)} className="border-b border-ink/50 text-[15px] text-ink/80 hover:text-ink">
                  Cancel
                </button>
              </div>
            )}
          </main>
        </div>

        {/* phones: the filters, a row of short ribbons under the map, and the capture */}
        {!full && phone && (
          <MapRibbonTabs value={filter} onToggle={toggleFilter} matches={filterCount}>
            <MapTools onCapture={() => setCapturing(true)} />
          </MapRibbonTabs>
        )}
        {/* under the map: the last five events (wide screens: under the grid, see below) */}
        {!full && <WarFeed entries={world.feed} className="mt-3 xl:hidden" />}

        {/* the side panel, a manuscript page: beside the map from 1280 px, exactly as tall as the
            frame (top and foot lined up with it; longer content scrolls inside), under it below */}
        <aside
          className={`manuscript-ink panel-frame ${
            full
              ? `!fixed inset-y-0 right-0 z-[60] w-[360px] transition-transform duration-300 ${panelOpen ? "translate-x-0" : "translate-x-full"}`
              : "mx-3 mt-4 md:mx-0 xl:sticky xl:top-3 xl:mt-(--frame-top) xl:h-(--frame-h)"
          }`}
          style={
            {
              "--frame-top": `${frameBox?.top ?? 0}px`,
              "--frame-h": frameBox ? `${frameBox.bottom - frameBox.top}px` : "none",
            } as React.CSSProperties
          }
        >
          {full && (
            <button
              onClick={() => setPanelOpen(false)}
              className="absolute right-9 top-[72px] z-[3] grid h-8 w-8 place-items-center text-xl text-ink/70 hover:text-blood"
              aria-label="Close the panel"
            >
              ×
            </button>
          )}
          {/* the page scrolls inside the frame; the frame stays put around it */}
          <div ref={scrollRef} className={`panel-scroll px-2 py-1 ${full ? "h-full overflow-y-auto" : "xl:h-full xl:overflow-y-auto"}`}>
            {panel}
          </div>
        </aside>

        {/* phones: the chosen cell in a sheet over the map's foot */}
        {phone && (battlePanel ?? cellPanel) && drawerOpen && (
          <div className="manuscript fixed inset-x-0 bottom-0 z-40 max-h-[70dvh] overflow-y-auto px-4 pb-6 pt-1 [&>section:first-of-type>*:first-child]:mt-2">
            {guide.step && <GuideCard inline step={guide.step} cell={selected} onSkip={guide.finish} />}
            {battlePanel ?? cellPanel}
          </div>
        )}
      </div>

      {/* wide screens: the last five events, centred under the map's column */}
      {!full && <WarFeed entries={world.feed} className="relative z-[1] -mt-2 mb-2 hidden xl:flex xl:pr-[356px]" />}

      {/* under the map: the War Council, full width (centred), under an ornament */}
      <section className="relative z-[1] px-3 pb-10 pt-2 md:px-6">
        {/* the Monk's three latest lines (live war only) */}
        {!full && <MonkBox live={live} />}
        {council && (
          <div className="mx-auto max-w-[900px]">
            <Divider className="!my-6 !w-[220px]" />
            {council}
          </div>
        )}
        <div className="mx-auto mt-8 max-w-[900px]">{note}</div>
      </section>
      <WarTutorial />
      {knell && <KnellOverlay season={knell} onClose={closeKnell} />}
      {reporting && me && (
        <WarReportDialog
          api={mapApi}
          data={{
            player: live ? me : { ...me, bestTake: demoBestTake(cells, me.faction, Date.now()) },
            cellsHeld: cellsHeldBy(cells, me.faction),
            season,
          }}
          onClose={() => setReporting(false)}
        />
      )}
      {capturing && <CaptureDialog api={mapApi} season={season} scores={world.scores} onClose={() => setCapturing(false)} />}
    </div>
  );
}

/** The zoom buttons, small round gold seals inside the frame: closer, farther, and full screen (⤢ / ⤡). */
function ZoomButtons({ api, full, onFull }: { api: MapApi | null; full: boolean; onFull: () => void }) {
  return (
    <>
      <button className="seal-btn" onClick={() => api?.zoomBy(1.4)} aria-label="Zoom in" title="Zoom in">
        +
      </button>
      <button className="seal-btn" onClick={() => api?.zoomBy(1 / 1.4)} aria-label="Zoom out" title="Zoom out">
        −
      </button>
      <button
        className="seal-btn !text-[13px]"
        onClick={onFull}
        aria-label={full ? "Leave full screen" : "Full screen"}
        title={full ? "Leave full screen (Esc)" : "Full screen"}
        aria-pressed={full}
      >
        {full ? "⤡" : "⤢"}
      </button>
    </>
  );
}

/** Phones (under Tailwind md): the cell opens in a sheet; larger screens show it in the panel. */
function usePhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return phone;
}
