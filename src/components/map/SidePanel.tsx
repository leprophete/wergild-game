"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BUY_URL,
  COOLDOWN_MINUTES,
  DIMINISHING_THRESHOLD,
  HORN_COOLDOWN_HOURS,
  HORN_HOURS,
  HORN_MULTIPLIER,
  HORN_RALLY_MIN,
  HORN_RALLY_MINUTES,
  KING_BOUNTY_RENOWN,
  MAX_FORCE_PER_CELL,
  VETERAN_MAX_DAYS,
} from "@config/game";
import { useWalletModal } from "@/components/wallet/WalletModal";
import { Divider, Lore } from "@/components/Ornaments";
import { FACTION_BY_ID, type FactionId } from "@/lib/factions";
import { STATIC_CELLS, cellLabel } from "@/lib/map/layout";
import {
  isContested,
  playerForce,
  playerRawForce,
  rankedForces,
  veteranMultiplier,
  type CellState,
  type GameEvent,
  type PlayerState,
} from "@/lib/map/state";
import { inZone, type WarHorn } from "@/lib/map/state";
import { deployBlocker, maxDeployable } from "@/lib/map/demoActions";
import { Champion } from "./Champion";
import { shownForce } from "@/lib/map/veil";
import { TERRAIN_TEXT, terrainAt } from "@/lib/map/mask";

const fmt = (n: number) => n.toLocaleString("en-US");

/** One ledger line: the label in small caps on the left, the value on the right (hint under it). */
function Row({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="ledger-row">
      <span className="ledger-label">{label}</span>
      <span className="ledger-value">
        {value}
        {hint && <span className="ledger-hint">{hint}</span>}
      </span>
    </div>
  );
}

export function MyArmy({ player, deployed, onReport }: { player: PlayerState; deployed: number; onReport?: () => void }) {
  const f = FACTION_BY_ID[player.faction];
  const force = playerForce(player);
  const mult = veteranMultiplier(player.ageDays);
  return (
    <section>
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={f.crest} alt="" className="h-12 w-auto drop-shadow" />
        <div className="min-w-0">
          <h2 className="font-display text-sm font-semibold tracking-[0.18em] text-gold">MY ARMY</h2>
          <div className="truncate text-[15px] text-parchment/85">
            {f.name} ·{" "}
            <span className="font-book text-parchment/60">
              {player.wallet.length > 12 ? `${player.wallet.slice(0, 4)}…${player.wallet.slice(-4)}` : player.wallet}
            </span>
          </div>
        </div>
      </div>
      {!player.excluded && <Champion player={player} />}
      {!player.excluded && onReport && (
        <div className="mt-1.5 text-center">
          <button onClick={onReport} className="font-display text-[11px] font-semibold tracking-[0.18em] text-blood underline decoration-blood/40 underline-offset-4 hover:text-ink">
            WAR REPORT · SHARE ON X
          </button>
        </div>
      )}
      <div className="ledger-compact mt-3">
        <Row label="Total force" value={fmt(force)} hint={`${fmt(player.soldiers)} soldiers × ${mult.toFixed(2)}`} />
        <Row label="Reserve" value={fmt(force - deployed)} hint={`${fmt(deployed)} deployed`} />
        <Row label="Seniority" value={`${player.ageDays} days`} hint={`×2 at ${VETERAN_MAX_DAYS} days`} />
        <Row label="Veteran bonus" value={`+${Math.round((mult - 1) * 100)}%`} />
      </div>
      {playerRawForce(player) > DIMINISHING_THRESHOLD && (
        <p className="mt-2 text-[13px] italic text-parchment/65">
          A Banner&apos;s total on one cell counts for less above {fmt(DIMINISHING_THRESHOLD)}: spread out
        </p>
      )}
      {player.soldiers === 0 && <RecruitNotice />}
    </section>
  );
}

function useMinuteTick() {
  const [, set] = useState(0);
  useEffect(() => {
    const id = setInterval(() => set((n) => n + 1), 15_000);
    return () => clearInterval(id);
  }, []);
}

/** The King's war horn: sound it over this cell, or how long it still rests. */
function HornCall({ horn, now }: { horn: { readyAt: number | null; onSound: () => Promise<string | null> | void }; now: number }) {
  const [state, setState] = useState<"idle" | "pending" | "sounded">("idle");
  const [error, setError] = useState<string | null>(null);
  const rest = horn.readyAt ? Math.ceil((horn.readyAt - now) / 60_000) : 0;
  const sound = async () => {
    setState("pending");
    setError(null);
    const err = await horn.onSound();
    setError(err ?? null);
    setState(err ? "idle" : "sounded");
  };
  return (
    <div className="mt-4 border-t border-ink/15 pt-3">
      {state === "sounded" ? (
        <p className="text-[14px] italic text-parchment/75">The horn has sounded. Your Banner has {HORN_RALLY_MINUTES} minutes to answer.</p>
      ) : rest > 0 ? (
        <p className="text-[14px] italic text-parchment/60">
          Your war horn rests · ready in {rest >= 60 ? `${Math.floor(rest / 60)} h ${rest % 60} min` : `${rest} min`}.
        </p>
      ) : (
        <>
          <button
            onClick={sound}
            disabled={state === "pending"}
            className="font-display text-[12px] font-semibold tracking-[0.16em] text-blood underline decoration-blood/40 underline-offset-4 hover:text-ink disabled:opacity-50"
          >
            {state === "pending" ? "THE HORN IS RAISED…" : "SOUND THE WAR HORN"}
          </button>
          <p className="mt-1 text-[13px] italic text-parchment/60">
            As King: if {HORN_RALLY_MIN} of your Banner (or a fifth of its fighters) march here within the hour, this field
            scores ×{HORN_MULTIPLIER} for you for {HORN_HOURS} hours. Once every {HORN_COOLDOWN_HOURS} hours.
          </p>
        </>
      )}
      {error && <p className="mt-1 text-[14px] text-blood">{error}</p>}
    </div>
  );
}

export function CellPanel({
  cells,
  cellId,
  player,
  reserve,
  events,
  onDeploy,
  onWithdraw,
  onMove,
  onClose,
  actionsLocked,
  terrainOn = false,
  bounty = null,
  horns = [],
  horn,
  fortressName = null,
}: {
  /** rule 12: the name this fortress bears, carved in an earlier season */
  fortressName?: string | null;
  /** rule 12 (powers): war horns calling to this cell, or doubling it */
  horns?: WarHorn[];
  /** rule 12 (powers): I am my Banner's King — I may sound the war horn (readyAt: still resting) */
  horn?: { readyAt: number | null; onSound: () => Promise<string | null> | void };
  /** rule 12 (powers): a King's bounty is on this cell — his Banner */
  bounty?: FactionId | null;
  /** rule 12: the season plays with terrain (the terrain's effect is shown) */
  terrainOn?: boolean;
  cells: CellState[];
  cellId: number;
  /** null = spectator: read-only, no actions */
  player: PlayerState | null;
  /** when set, actions are not available yet and this explains why */
  actionsLocked?: string;
  reserve: number;
  events: GameEvent[];
  /** resolve with an error message to show, or null on success */
  onDeploy: (amount: number) => Promise<string | null> | void;
  onWithdraw: (amount: number) => Promise<string | null> | void;
  /** start picking a destination on the map for `amount` soldiers (live only) */
  onMove?: (amount: number) => void;
  onClose: () => void;
}) {
  useMinuteTick();
  const c = cells[cellId];
  const sc = STATIC_CELLS[cellId];
  const owner = c.owner ? FACTION_BY_ID[c.owner] : null;
  const ranked = rankedForces(c);
  const total = ranked.reduce((s, r) => s + r.force, 0);
  const contested = isContested(c);
  const now = Date.now();
  const wetMin = c.wetUntil && c.wetUntil > now ? Math.ceil((c.wetUntil - now) / 60_000) : 0;
  const blocker = player ? deployBlocker(cells, cellId, player.faction) : "Connect your wallet to deploy.";
  const maxDeploy = blocker ? 0 : maxDeployable(c, reserve);
  const [mode, setMode] = useState<"deploy" | "withdraw" | "move">("deploy");
  const max = mode === "deploy" ? maxDeploy : wetMin ? 0 : c.mine;
  const [amount, setAmount] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setAmount(0);
    setError(null);
  }, [cellId, mode]);
  const amt = Math.min(amount, max);
  const modes = onMove ? (["deploy", "withdraw", "move"] as const) : (["deploy", "withdraw"] as const);

  const act = async () => {
    if (amt <= 0 || pending) return;
    if (mode === "move") return onMove?.(amt);
    setPending(true);
    setError(null);
    try {
      const err = await (mode === "deploy" ? onDeploy(amt) : onWithdraw(amt));
      if (err) setError(err);
      else setAmount(0);
    } finally {
      setPending(false);
    }
  };
  const cellEvents = events.filter((e) => e.endsAt > now && inZone(sc.x, sc.y, e.zone));

  const tags: string[] = [];
  if (sc.baseOf) tags.push(`Base camp of ${FACTION_BY_ID[sc.baseOf].name}`);
  if (sc.kind === "bonus") tags.push("Watchtower · 3 pts/h");
  if (sc.kind === "bridge") tags.push("Bridge");
  if (bounty) tags.push(`King's bounty · +${KING_BOUNTY_RENOWN} Renown to whoever takes it from ${FACTION_BY_ID[bounty].name}`);
  const terr = terrainAt(cellId);
  if (terr) {
    const title = terr === "fortress" && fortressName ? `${TERRAIN_TEXT[terr].name} “${fortressName}”` : TERRAIN_TEXT[terr].name;
    tags.push(terrainOn ? `${title} · ${TERRAIN_TEXT[terr].effect}` : title);
  }
  for (const h of horns) {
    const who = FACTION_BY_ID[h.faction].name;
    const left = Math.max(1, Math.ceil((h.blownAt + HORN_RALLY_MINUTES * 60_000 - now) / 60_000));
    const hm = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    if (h.until === null) tags.push(`War horn of ${who} · ${h.rallied}/${h.needed} answered · ${left} min left`);
    else tags.push(`War horn of ${who} answered · ×${HORN_MULTIPLIER} for them from ${hm(h.from!)} to ${hm(h.until)}`);
  }
  if (sc.kind === "blocked") tags.push("Sea or river · impassable");
  if (sc.region && !sc.baseOf) tags.push(FACTION_BY_ID[sc.region].homeland);

  return (
    <section data-cell-panel>
      <Divider />
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="ledger-label">Cell</div>
          <h3 className="font-display text-xl font-semibold tracking-[0.06em] text-parchment">{cellLabel(cellId)}</h3>
        </div>
        <button onClick={onClose} className="px-2 py-1 text-parchment/60 hover:text-blood" aria-label="Close">
          ✕
        </button>
      </div>
      <p className="mt-0.5 text-[15px] italic leading-snug text-parchment/75">
        {tags.join(" · ")}
        {contested && <span className="not-italic text-blood">{tags.length ? " · " : ""}Contested</span>}
        {cellEvents.map((e) => (
          <span key={e.id} className="not-italic text-gold">
            {" · "}
            {e.type === "tithe" ? "The Tithe ×3" : e.type === "plague" ? "The Plague is coming" : e.type === "blitz" ? "The Weekend Blitz" : "The Rush"}
          </span>
        ))}
      </p>

      {sc.kind !== "blocked" && (
        <>
          <div className="mt-4 flex items-center gap-3">
            {owner ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={owner.crest} alt="" className="h-10 w-auto" />
                <div>
                  <div className="font-display text-sm tracking-wider text-parchment">{owner.name.toUpperCase()}</div>
                  <div className="font-book text-[15px] italic text-parchment/70">“{owner.motto}”</div>
                </div>
              </>
            ) : (
              <div className="font-book text-[16px] italic text-parchment/70">Unclaimed land. No Banner flies here.</div>
            )}
          </div>

          {ranked.length > 0 && (
            <ul className="mt-3">
              {ranked.map((r) => {
                const f = FACTION_BY_ID[r.faction];
                return (
                  <li key={r.faction} className="ledger-row flex-wrap !gap-y-0.5">
                    <span className={`text-[16px] ${r.faction === c.owner ? "text-parchment" : "text-parchment/70"}`}>{f.name}</span>
                    <span className="ledger-value">{shownForce(r.faction, r.force)}</span>
                    {/* the share of the cell's force, a thin wash of the Banner's colour */}
                    <span className="block h-[3px] w-full bg-ink/10">
                      <span className="block h-full" style={{ width: `${(r.force / total) * 100}%`, background: f.color }} />
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          {!player || actionsLocked ? (
            <div className="mt-4">
              {player && <Row label="My soldiers here" value={fmt(c.mine)} />}
              <p className="mt-2 text-[15px] italic text-parchment/70">
                {actionsLocked ?? "Connect your wallet to deploy or withdraw soldiers here."}
              </p>
            </div>
          ) : (
          <div className="mt-4">
            <Row label="My soldiers here" value={fmt(c.mine)} />
            {wetMin > 0 && (
              <div className="mt-1 text-[14px] italic text-[#2c4a7a]">Ink still wet · locked for {wetMin} min</div>
            )}

            <div className="ink-tabs mt-4 pl-2.5" role="tablist" aria-label="Order">
              {modes.map((m) => (
                <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className="ink-tab capitalize">
                  {m}
                </button>
              ))}
            </div>

            {mode === "deploy" && blocker && <p className="mt-3 text-[14px] text-blood">{blocker}</p>}
            {mode !== "deploy" && c.mine === 0 && <p className="mt-3 text-[14px] italic text-parchment/65">You have no soldiers on this cell.</p>}
            {mode !== "deploy" && c.mine > 0 && wetMin > 0 && (
              <p className="mt-3 text-[14px] italic text-parchment/65">Soldiers can leave once the ink has dried ({COOLDOWN_MINUTES} min cooldown).</p>
            )}

            {max > 0 && (
              <div className="mt-3">
                <input
                  type="range"
                  min={0}
                  max={max}
                  step={Math.max(1, Math.round(max / 200))}
                  value={amt}
                  onChange={(e) => setAmount(Number(e.target.value))}
                  className="w-full accent-[#7c1d14]"
                  aria-label="Amount"
                />
                <div className="mt-1 flex items-center justify-between gap-2">
                  <input
                    type="number"
                    min={0}
                    max={max}
                    value={amt}
                    onChange={(e) => setAmount(Math.max(0, Math.min(max, Math.floor(Number(e.target.value) || 0))))}
                    className="w-28 border-0 border-b border-ink/40 bg-transparent px-1 py-0.5 font-book text-[16px] text-parchment focus:border-ink focus:outline-none"
                  />
                  <button onClick={() => setAmount(max)} className="text-[14px] text-gold underline-offset-2 hover:underline">
                    Max {fmt(max)}
                  </button>
                </div>
                <button
                  disabled={amt <= 0 || pending}
                  onClick={act}
                  className="wax-btn mt-3"
                >
                  {pending
                    ? "The quill is writing…"
                    : mode === "deploy"
                      ? `Deploy ${fmt(amt)}`
                      : mode === "withdraw"
                        ? `Withdraw ${fmt(amt)}`
                        : `Move ${fmt(amt)} · pick a cell`}
                </button>
                {error && <p className="mt-2 text-[14px] text-blood">{error}</p>}
                {mode === "deploy" && (
                  <p className="mt-2 text-[13px] italic text-parchment/60">
                    Max {fmt(MAX_FORCE_PER_CELL)} force per player per cell. Soldiers stay {COOLDOWN_MINUTES} min.
                  </p>
                )}
              </div>
            )}
            {horn && !sc.baseOf && <HornCall horn={horn} now={now} />}
          </div>
          )}
        </>
      )}
    </section>
  );
}

export function SpectatorCard({ signedIn = false }: { signedIn?: boolean }) {
  const { open } = useWalletModal();
  // signed in, but no war to join yet (the demo map before launch): nothing to connect
  if (signedIn)
    return (
      <section>
        <h2 className="font-display text-sm font-semibold tracking-[0.18em] text-gold">SPECTATOR</h2>
        <Lore className="mt-3">Your wallet is signed in. The war has not begun: Season I opens at launch.</Lore>
        <p className="clear-left mt-2 text-[15px] italic text-parchment/65">Tap a cell to see who holds it and with what force.</p>
      </section>
    );
  return (
    <section>
      <h2 className="font-display text-sm font-semibold tracking-[0.18em] text-gold">SPECTATOR</h2>
      <Lore className="mt-3">You are watching the war from the hill, while the five Banners bleed for every field.</Lore>
      <p className="clear-left mt-2 text-[15px] italic text-parchment/65">Tap a cell to see who holds it and with what force.</p>
      <button onClick={open} className="wax-btn mt-4">
        Connect wallet to play
      </button>
    </section>
  );
}

/** Signed in, but no oath sworn yet. */
export function ChooseBannerCard({ soldiers }: { soldiers: number }) {
  return (
    <section>
      <h2 className="font-display text-sm font-semibold tracking-[0.18em] text-gold">NO BANNER YET</h2>
      <Lore className="mt-3">Swear your oath to one of the five Banners, and its colours will march with you across the map.</Lore>
      <Link
        href="/join"
        className="wax-btn mt-4"
      >
        Choose a Banner
      </Link>
      {soldiers === 0 && <RecruitNotice />}
    </section>
  );
}

/** Onboarding step 3: no $WERGILD yet. */
export function RecruitNotice() {
  return (
    <div className="ledger-row mt-3 !border-blood/40">
      <span className="text-[15px] text-blood">You have 0 soldiers.</span>
      <a
        href={BUY_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="font-display text-[12px] font-semibold tracking-[0.14em] text-blood underline underline-offset-4 hover:no-underline"
      >
        Recruit
      </a>
    </div>
  );
}

export function HomelandCard({ factionId }: { factionId: PlayerState["faction"] }) {
  const f = FACTION_BY_ID[factionId];
  return (
    <section>
      <Divider />
      <p className="text-[15px] italic text-parchment/65">Tap a cell to inspect it, deploy or withdraw.</p>
      <div className="mt-4 flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={f.homelandImg} alt={f.homeland} className="h-20 w-auto" />
        <div>
          <div className="ledger-label">Homeland</div>
          <div className="font-book text-lg italic text-parchment">{f.homeland}</div>
          <div className="font-display text-[11px] tracking-[0.15em] text-gold/80">{f.motto.toUpperCase()}</div>
        </div>
      </div>
    </section>
  );
}
