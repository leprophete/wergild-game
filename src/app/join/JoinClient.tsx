"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FACTION_CAP_MIN_FORCE, FACTION_CAP_PCT } from "@config/game";
import { isLaunched } from "@/lib/season";
import { FACTIONS, FACTION_BY_ID, type Faction, type FactionId } from "@/lib/factions";
import type { RankingResponse } from "@/lib/game/ranking";
import type { BannerStatus } from "@/lib/game/types";
import { useSession } from "@/components/wallet/SessionProvider";
import { useWalletModal } from "@/components/wallet/WalletModal";
import { RecruitNotice } from "@/components/map/SidePanel";
import { Lore } from "@/components/Ornaments";

const fmt = (n: number) => n.toLocaleString("en-US");

export default function JoinClient() {
  const router = useRouter();
  const { status, me, refresh } = useSession();
  const { open } = useWalletModal();
  const [banners, setBanners] = useState<Record<string, BannerStatus>>({});
  const [points, setPoints] = useState<Record<string, number> | null>(null);
  const [confirm, setConfirm] = useState<FactionId | null>(null);
  const [pending, setPending] = useState<FactionId | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/factions", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then((list: BannerStatus[]) => setBanners(Object.fromEntries(list.map((b) => [b.faction, b]))))
      .catch(() => {});
    // points this season (real data only; before launch the plates show "—")
    if (!isLaunched()) return;
    fetch("/api/ranking", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: RankingResponse | null) => d && setPoints(Object.fromEntries(d.factions.map((f) => [f.id, f.points]))))
      .catch(() => {});
  }, []);

  const signedIn = status === "signed-in" && me;
  const current = signedIn ? me.faction : null;
  // rule 12: leaving a sealed Banner is free
  const sealedMine = !!signedIn && !!current && !!me.bannerSealed;
  const canSwitch = !current || sealedMine || (me?.switchesLeft ?? 0) > 0;

  const swear = async (f: FactionId) => {
    setPending(f);
    setError(null);
    try {
      const r = await fetch("/api/faction/join", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ factionId: f }),
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body.message ?? "The oath could not be sworn. Try again.");
      await refresh();
      router.push("/map");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(null);
      setConfirm(null);
    }
  };

  const onPick = (f: FactionId) => {
    if (!signedIn) return open();
    if (f === current) return router.push("/map");
    if (current && !sealedMine) setConfirm(f);
    else void swear(f);
  };

  return (
    <div>
      <div className="text-center">
        <h1 className="font-display text-2xl font-semibold tracking-[0.2em] text-gold md:text-3xl">CHOOSE YOUR BANNER</h1>
        <Lore className="mx-auto mt-3 max-w-xl text-left text-[17px]">
          Five Banners hang in the hall. Swear your oath to one, and march under it until the Knell.
        </Lore>
        {!signedIn && status !== "loading" && (
          <button onClick={open} className="mt-5 rounded-md bg-gold px-5 py-2 text-sm font-semibold text-charcoal hover:brightness-110">
            Connect wallet to swear
          </button>
        )}
        {signedIn && me.soldiers === 0 && (
          <div className="mx-auto mt-5 max-w-sm text-left">
            <RecruitNotice />
            <p className="mt-1 text-center text-xs text-parchment/45">You can still choose a Banner now.</p>
          </div>
        )}
        {sealedMine && (
          <p className="mx-auto mt-4 max-w-md text-sm text-[#e7c98f]">
            {FACTION_BY_ID[current].name} is sealed this season. Swear to an open Banner: it costs no change of Banner.
          </p>
        )}
        {signedIn && current && !sealedMine && (
          <p className="mt-4 text-sm text-parchment/60">
            You march with <span className="text-gold">{FACTION_BY_ID[current].name}</span>.{" "}
            {me.switchesLeft > 0 ? "You may change Banner once this season." : "You have no change of Banner left this season."}
          </p>
        )}
        {error && <p className="mt-4 text-sm text-[#e7b4a8]">{error}</p>}
      </div>

      {/* the five Banners, one illustrated plate each, one after another */}
      <div className="plates mt-10">
        {FACTIONS.map((f, i) => {
          const b = banners[f.id];
          const closed = !!b?.closed && f.id !== current;
          const sealed = !!b?.sealed;
          const mine = f.id === current && !sealed;
          const disabled = !!pending || (!!signedIn && !mine && (closed || !canSwitch));
          return (
            <Plate
              key={f.id}
              faction={f}
              first={i === 0}
              power={b?.powers ? f.power : null}
              stats={
                isLaunched() && b
                  ? { sworn: fmt(b.members), points: points ? fmt(points[f.id] ?? 0) : "—", share: `${b.sharePct}%` }
                  : { sworn: "—", points: "—", share: "—" }
              }
              action={
                mine ? (
                  <span className="plate-badge">Your Banner</span>
                ) : sealed ? (
                  <span className="plate-badge plate-badge-closed">
                    Sealed{b?.opensAt ? ` — opens when ${fmt(b.opensAt)} have sworn` : " this season"}
                  </span>
                ) : closed ? (
                  <span className="plate-badge plate-badge-closed">Closed to newcomers</span>
                ) : (
                  <button type="button" onClick={() => onPick(f.id)} disabled={disabled} className="wax-btn plate-btn">
                    {pending === f.id ? "Swearing…" : current && !canSwitch ? "Oath locked this season" : "Swear to this Banner"}
                  </button>
                )
              }
            />
          );
        })}
      </div>
      <p className="mt-10 text-center text-[15px] italic text-parchment/55">
        Once the realm counts {FACTION_CAP_MIN_FORCE.toLocaleString("en-US")} force, a Banner holding more than{" "}
        {FACTION_CAP_PCT}% of it is closed to newcomers until it falls back below.
      </p>

      {confirm && current && (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-black/70 p-4" onClick={() => setConfirm(null)}>
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-sm rounded-lg border border-gold/50 bg-[#191613] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display tracking-[0.15em] text-gold">BREAK YOUR OATH?</h3>
            <p className="mt-2 text-sm text-parchment/75">
              You will leave {FACTION_BY_ID[current].name} for {FACTION_BY_ID[confirm].name}. All your soldiers return to
              reserve, and you cannot change Banner again this season.
            </p>
            <div className="mt-4 flex gap-2">
              <button onClick={() => setConfirm(null)} className="flex-1 rounded-md border border-gold/40 py-2 text-sm text-parchment/80">
                Stay
              </button>
              <button
                onClick={() => swear(confirm)}
                disabled={!!pending}
                className="flex-1 rounded-md bg-blood py-2 text-sm font-semibold text-parchment hover:brightness-110 disabled:opacity-50"
              >
                {pending ? "…" : "Change Banner"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Each plate's size and where its empty parchment column lies (inside the gold frame), in % of
 * the plate: left, right, top, bottom. Tuned by eye on each picture.
 */
const PLATES: Record<FactionId, { w: number; h: number; box: [number, number, number, number] }> = {
  goblins: { w: 938, h: 1670, box: [69.5, 4.5, 12, 10] },
  changelings: { w: 1024, h: 1536, box: [65.5, 5, 11, 9] },
  knaves: { w: 938, h: 1670, box: [69.5, 4.5, 12, 10] },
  unburied: { w: 938, h: 1670, box: [69.5, 4.5, 12, 10] },
  wretches: { w: 938, h: 1670, box: [69.5, 4.5, 12, 10] },
};

/**
 * One Banner's plate (public/factions/plates/<id>.webp): an engraved illustration with an empty
 * parchment column on its right, shown whole at its own ratio (never cropped). The real text is
 * HTML, laid over that column on larger screens and under the picture on phones.
 */
function Plate({
  faction: f,
  first,
  power,
  stats,
  action,
}: {
  faction: Faction;
  first: boolean;
  power: { name: string; text: string } | null;
  stats: { sworn: string; points: string; share: string };
  action: React.ReactNode;
}) {
  const pl = PLATES[f.id];
  const [l, r, t, b] = pl.box;
  return (
    <article
      className="plate"
      aria-labelledby={`plate-${f.id}`}
      style={{ "--pl": `${l}%`, "--pr": `${r}%`, "--pt": `${t}%`, "--pb": `${b}%` } as React.CSSProperties}
    >
      <div className="plate-art">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/factions/plates/${f.id}.webp`}
          alt=""
          width={pl.w}
          height={pl.h}
          loading={first ? "eager" : "lazy"}
          fetchPriority={first ? "high" : "auto"}
          decoding="async"
          draggable={false}
        />
      </div>
      <div className="plate-text">
        <h2 id={`plate-${f.id}`} className="plate-title">
          {f.name}
        </h2>
        <p className="plate-motto">“{f.motto}”</p>
        {power && (
          <p className="mt-2 text-[15px] leading-snug text-[#2a1c11]">
            <span className="font-display text-[12px] font-semibold uppercase tracking-[0.14em] text-[#8f2418]">{power.name}</span>
            {" · "}
            <span className="italic">{power.text}</span>
          </p>
        )}
        <dl className="plate-stats">
          <div>
            <dt>Homeland</dt>
            <dd>{f.homeland}</dd>
          </div>
          <div>
            <dt>Sworn players</dt>
            <dd>{stats.sworn}</dd>
          </div>
          <div>
            <dt>Points this season</dt>
            <dd>{stats.points}</dd>
          </div>
          <div>
            <dt>Share of force</dt>
            <dd>{stats.share}</dd>
          </div>
        </dl>
        <div className="plate-action">{action}</div>
      </div>
      <Link href={`/banner/${f.id}`} className="plate-more">
        About this Banner →
      </Link>
    </article>
  );
}
