"use client";

import { roman } from "@/lib/roman";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FACTIONS, FACTION_BY_ID, type FactionId } from "@/lib/factions";
import { STATIC_CELLS, cellLabel } from "@/lib/map/layout";
import { generateFakeWorld } from "@/lib/map/fakeState";
import { applyDeploy, applyWithdraw } from "@/lib/map/demoActions";
import { payloadToCells } from "@/lib/map/remote";
import { useLiveMap } from "@/lib/map/useLiveMap";
import { playerForce, type CellState, type FeedEntry, type GameEvent, type PlayerState } from "@/lib/map/state";
import { filterMatches, type MapFilter } from "@/lib/map/render";
import { supabaseConfigured } from "@/lib/supabase/client";
import MapCanvas, { type MapApi } from "./MapCanvas";
import { MapTools } from "./MapTools";
import { MapIlluminations } from "./Illuminations";
import { FRAME_RECT, FRAMED_EXTENT, FRAMED_EXTENT_RIDER, MAP_RATIO, MAP_RATIO_RIDER, RIDER_RECT } from "@/lib/map/illuminations";
import { Chronicle, buildChronicle, type Capture } from "./Chronicle";
import { CaptureDialog } from "./CaptureDialog";
import { GuideCard, canDeployOn, deployTargets, useFirstDeployGuide } from "./Guide";
import { play } from "@/lib/sound";
import { MiniBanners, TopBar } from "./TopBar";
import { WarCouncil } from "./WarCouncil";
import { CellPanel, ChooseBannerCard, HomelandCard, MyArmy, SpectatorCard, TheWar } from "./SidePanel";
import { useSession } from "@/components/wallet/SessionProvider";
import { ActivityFeed } from "./ActivityFeed";
import { MapFilters } from "./MapFilters";
import { KnellOverlay, useKnell } from "./KnellOverlay";
import { signalMapReady } from "./MapLoader";
import { MapFrame, PanelCrown } from "@/components/Ornaments";


interface World {
  mode: "live" | "demo";
  cells: CellState[];
  events: GameEvent[];
  feed: FeedEntry[];
  season: { number: number; name: string; startsAt: number; endsAt: number };
  scores: Record<FactionId, number>;
  lastHour: Record<FactionId, number>;
  /** cells taken while this page is open (newest first): the Chronicle */
  captures: Capture[];
  /** the last scored hours (newest first): the Chronicle */
  hours: [number, number[]][];
  /** null = spectator (wallet connection arrives in step 3) */
  player: PlayerState | null;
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
    });
  }, [demo]);

  useEffect(() => {
    if (demo || !payload) return;
    const cells = payloadToCells(payload);
    // activity feed: what changed hands since the last snapshot
    const fresh: FeedEntry[] = [];
    const taken: Capture[] = [];
    const prev = prevOwners.current;
    if (prev) {
      for (const c of cells) {
        if (prev[c.id] === c.owner) continue;
        const at = Date.now();
        if (c.owner) taken.push({ at, faction: c.owner, cell: c.id });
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
  const [drawerOpen, setDrawerOpen] = useState(false);
  const live = world?.mode === "live";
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
        ? { wallet: account.wallet, faction: account.faction, soldiers: account.soldiers, ageDays: account.ageDays }
        : null
      : world.player;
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

  // full screen (the ⤢ button): the map takes the whole screen, the panel is a drawer on the right
  const [full, setFull] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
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
            play("quill");
            setMoveFrom(null);
            setSelected(id);
          }
        });
        return;
      }
      setSelected(id);
      if (id !== null) setDrawerOpen(true);
    },
    [post],
  );

  if (!world) {
    // the map cannot load: let the loading screen go and show why
    if (status === "offline" || status === "no-season") queueMicrotask(signalMapReady);
    const msg =
      status === "offline"
        ? "The map could not be reached. Retrying…"
        : status === "no-season"
          ? "No season is running. The Banners rest."
          : "Unrolling the map…";
    return <div className="grid h-dvh place-items-center bg-charcoal font-fell text-lg italic text-parchment/70">{msg}</div>;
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
        play("quill");
        mapApi?.stamp(selected, me.faction);
      }
      return err;
    }
    play("quill");
    mapApi?.stamp(selected, me.faction);
    const { cells, took } = applyDeploy(world.cells, selected, me.faction, amount, Date.now());
    setWorld({ ...world, cells });
    if (took) feedPush(`${FACTION_BY_ID[took].name} took ${cellLabel(selected)}`, { faction: took, cell: selected });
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

  const cellPanel =
    selected !== null ? (
      <CellPanel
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
  const footnote =
    world.mode === "demo"
      ? "Demo data · generated locally."
      : `Live · Season ${roman(world.season.number)} · updates in real time${status === "offline" ? " (reconnecting…)" : ""}.`;
  const chronicle = buildChronicle({
    captures: world.captures,
    hours: world.hours,
    events: world.events,
    season: world.season,
    now: Date.now(),
  });
  const panel = (
    <>
      <PanelCrown className="-mt-1 mb-4" />
      {me ? (
        <MyArmy player={me} deployed={deployed} />
      ) : account ? (
        <ChooseBannerCard soldiers={account.soldiers} />
      ) : (
        <SpectatorCard />
      )}
      {cellPanel ?? (me ? <HomelandCard factionId={me.faction} /> : null)}
      <Chronicle entries={chronicle} />
    </>
  );
  // the Banner's private chat (signed-in, sworn players of the live war only) and the state of the war:
  // in the drawer on phones, under the map on larger screens
  const council = live && me ? <WarCouncil faction={me.faction} /> : null;
  const war = <TheWar scores={world.scores} lastHour={world.lastHour} myFaction={me?.faction ?? null} />;
  const note = <p className="mt-6 text-[11px] text-parchment/35">{footnote}</p>;

  const sub = `Season ${roman(world.season.number)} of $WERGILD · the war of the five Banners`;
  return (
    // Three rows, nothing over another: the header, the banner bar, then the map (left, flexible)
    // and the side panel (right, fixed). Phones: one screen, the panel in a drawer. Larger
    // screens: the page scrolls on to the War Council and The War, under the map.
    <div className="leather-bg relative flex flex-col text-parchment max-md:h-dvh md:min-h-dvh">
      <div className="leather-vignette" aria-hidden />
      <TopBar seasonNumber={world.season.number} seasonName={world.season.name} endsAt={world.season.endsAt} />

      {/* row 2: the banner bar */}
      <div className="relative z-[2] h-[138px] shrink-0 md:h-[176px]">
        <MiniBanners
          scores={world.scores}
          myFaction={me?.faction ?? null}
          onPick={() => router.push("/ranking")}
          gains={scoreTick ? { at: scoreTick.at, by: scoreTick.gains } : undefined}
        />
      </div>

      {/* row 3: the map (all the width left, its frame's ratio) and the side panel (360 px), with
          the zoom gutter (56 px) between them. Under 1280 px the panel goes under the map.
          Full screen: the map takes the whole screen, the panel becomes a drawer on the right. */}
      <div
        className={`relative flex min-h-0 flex-1 flex-col md:flex-none md:px-4 md:pb-4 xl:grid xl:grid-cols-[minmax(0,1fr)_360px] ${full ? "z-[70]" : "z-[1]"}`}
      >
        <div
          className={
            full
              ? "leather-bg fixed inset-0 z-50 flex flex-col px-4 pb-4"
              : "flex min-h-0 min-w-0 flex-1 flex-col"
          }
        >
          {/* the map's tools, above it: filters on the left, capture and sound on the right
              (and, under 1280 px, the zoom buttons: there is no gutter) */}
          <div className="relative z-20 flex h-12 shrink-0 items-center justify-between gap-2 px-3 md:h-12 md:px-0">
            <MapFilters value={filter} onToggle={(f) => setFilter((cur) => (cur === f ? "all" : f))} matches={filterCount} />
            <div className="flex shrink-0 items-center gap-1.5">
              {!full && (
                <div className="mr-1.5 hidden gap-1.5 md:flex xl:hidden">
                  <ZoomButtons api={mapApi} full={full} onFull={toggleFull} row />
                </div>
              )}
              {full && (
                <button
                  className="h-9 rounded-md border border-gold/40 bg-charcoal/85 px-3 font-display text-[11px] tracking-[0.18em] text-gold shadow-lg hover:border-gold"
                  onClick={() => setPanelOpen((o) => !o)}
                  aria-expanded={panelOpen}
                >
                  {panelOpen ? "CLOSE" : "PANEL"}
                </button>
              )}
              <MapTools onCapture={() => setCapturing(true)} />
            </div>
          </div>
          {/* the map's box keeps the frame's ratio and takes all the width (it may go a little
              below the window); the brass zoom column stands in a 56 px gutter on its right */}
          <div
            className={`flex min-h-0 flex-1 [--r:var(--r1)] min-[1200px]:[--r:var(--r2)] ${full ? "" : "md:flex-none md:items-start"}`}
            style={{ "--r1": MAP_RATIO, "--r2": MAP_RATIO_RIDER } as React.CSSProperties}
          >
            <main className={`relative min-w-0 flex-1 overflow-hidden ${full ? "h-full" : "md:aspect-(--r)"}`}>
              <MapCanvas
                cells={cells}
                myFaction={me?.faction ?? null}
                selectedId={selected}
                filter={filter}
                events={world.events}
                seasonTitle={world.season.name}
                seasonSub={sub}
                onSelect={select}
                onApi={setMapApi}
                overlay={<MapIlluminations title={world.season.name} sub={sub} />}
                extent={FRAMED_EXTENT}
                extentWide={FRAMED_EXTENT_RIDER}
                underlay={{ src: "/map/sea-surround.webp", rect: FRAME_RECT }}
                sheen={scoreTick ? { at: scoreTick.at, cells: scoreTick.cells } : undefined}
                fadeRect={RIDER_RECT}
                highlight={guide.step === "pick" || guide.step === "deploy" ? targets : undefined}
              />
              {/* phones: the thin gilded frame instead of the illuminated one (no rider) */}
              <div className="md:hidden">
                <MapFrame />
              </div>
              {guide.step && !moveFrom && <GuideCard step={guide.step} cell={selected} onSkip={guide.finish} />}
              {moveFrom && (
                <div className="absolute inset-x-3 top-3 z-20 mx-auto flex max-w-md items-center gap-3 rounded-md border border-gold bg-charcoal/95 px-3 py-2 text-sm shadow-xl">
                  <span className="flex-1 text-parchment/90">
                    March <span className="font-mono text-gold">{moveFrom.amount.toLocaleString("en-US")}</span> from{" "}
                    {cellLabel(moveFrom.cell)}: tap the destination.
                    {moveError && <span className="mt-0.5 block text-xs text-[#e7b4a8]">{moveError}</span>}
                  </span>
                  <button onClick={() => setMoveFrom(null)} className="rounded border border-gold/40 px-2 py-1 text-xs text-parchment/80">
                    Cancel
                  </button>
                </div>
              )}
              {/* phones: the last news over the sea (larger screens have the Chronicle) */}
              {world.feed.length > 0 && (
                <div className="absolute inset-x-0 bottom-[76px] md:hidden">
                  <ActivityFeed entries={world.feed} />
                </div>
              )}
            </main>
            {/* the brass zoom column, in a 56 px gutter between the map and the panel */}
            <div className={`w-14 shrink-0 flex-col items-center gap-2 pt-10 ${full ? "flex" : "hidden xl:flex"}`}>
              <ZoomButtons api={mapApi} full={full} onFull={toggleFull} />
            </div>
          </div>
        </div>

        {/* desktop: the side panel, beside the map, never over it: its full height, no inner scroll */}
        <aside
          className={`accent-border hidden rounded-md border bg-[#191613]/95 p-5 shadow-[0_14px_36px_rgba(0,0,0,0.6),0_2px_6px_rgba(0,0,0,0.5)] md:block lg:p-6 ${
            full
              ? `fixed inset-y-0 right-0 z-[60] w-[360px] pt-12 overflow-y-auto rounded-none border-y-0 border-r-0 transition-transform duration-300 ${panelOpen ? "translate-x-0" : "translate-x-full"}`
              : "mt-4 w-full xl:mt-0 xl:self-start"
          }`}
        >
          {full && (
            <button
              onClick={() => setPanelOpen(false)}
              className="absolute right-3 top-3 z-10 grid h-8 w-8 place-items-center rounded-md border border-gold/40 text-parchment/80 hover:border-gold hover:text-gold"
              aria-label="Close the panel"
            >
              ×
            </button>
          )}
          {panel}
        </aside>

        {/* mobile: bottom drawer */}
        <div
          className={`fixed inset-x-0 bottom-0 z-40 rounded-t-xl border-t border-gold/40 bg-[#191613] shadow-[0_-8px_24px_rgba(0,0,0,0.6)] transition-transform duration-300 md:hidden ${
            drawerOpen ? "translate-y-0" : "translate-y-[calc(100%-64px)]"
          }`}
        >
          <button className="flex h-16 w-full items-center justify-between px-4" onClick={() => setDrawerOpen((o) => !o)}>
            {me ? (
              <>
                <span className="flex items-center gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={FACTION_BY_ID[me.faction].crest} alt="" className="h-8 w-auto" />
                  <span className="font-display text-xs tracking-[0.18em] text-gold">MY ARMY</span>
                </span>
                <span className="font-mono text-sm">
                  {playerForce(me).toLocaleString("en-US")}{" "}
                  <span className="text-parchment/50">· reserve {reserve.toLocaleString("en-US")}</span>
                </span>
              </>
            ) : (
              <span className="font-display text-xs tracking-[0.18em] text-gold">{account ? "CHOOSE A BANNER" : "SPECTATOR"}</span>
            )}
            <span className={`text-parchment/60 transition ${drawerOpen ? "rotate-180" : ""}`}>⌃</span>
          </button>
          <div className="max-h-[62dvh] overflow-y-auto px-4 pb-6 [&>section:first-child]:mt-0 [&>section:first-child]:border-t-0 [&>section:first-child]:pt-0">
            {guide.step && drawerOpen && <GuideCard inline step={guide.step} cell={selected} onSkip={guide.finish} />}
            {cellPanel ?? (
              <>
                {panel}
                {council}
                {war}
                {note}
              </>
            )}
          </div>
        </div>
      </div>

      {/* larger screens: under the map */}
      <section className="relative z-[1] hidden border-t border-gold/40 md:block">
        <div className={`mx-auto grid gap-x-10 px-6 pb-12 pt-4 ${council ? "max-w-6xl lg:grid-cols-2" : "max-w-3xl"}`}>
          {council && <div>{council}</div>}
          <div>{war}</div>
        </div>
        <div className={`mx-auto px-6 pb-8 ${council ? "max-w-6xl" : "max-w-3xl"}`}>{note}</div>
      </section>
      {knell && <KnellOverlay season={knell} onClose={closeKnell} />}
      {capturing && <CaptureDialog api={mapApi} season={world.season} scores={world.scores} onClose={() => setCapturing(false)} />}
    </div>
  );
}

/** The brass zoom buttons: closer, farther, and full screen (⤢ / ⤡). */
function ZoomButtons({ api, full, onFull, row }: { api: MapApi | null; full: boolean; onFull: () => void; row?: boolean }) {
  const cls = row ? "brass-btn !h-9 !w-9 text-lg" : "brass-btn text-lg";
  return (
    <>
      <button className={cls} onClick={() => api?.zoomBy(1.4)} aria-label="Zoom in" title="Zoom in">
        +
      </button>
      <button className={cls} onClick={() => api?.zoomBy(1 / 1.4)} aria-label="Zoom out" title="Zoom out">
        −
      </button>
      <button
        className={`${cls} !text-[14px]`}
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
