/**
 * The Monk's Chronicle: one line of stylised medieval English per scored hour, written ONLY from
 * the facts score_tick() recorded for that hour (public.monk_chronicle.facts). No figure is ever
 * made up: every number in a line is read from the facts. Deterministic: the same facts always
 * give the same line (the wording varies with the hour, never at random).
 */
import { EXCLUDED_WALLETS } from "@config/game";
import { FACTION_BY_ID, FACTION_IDS, type FactionId } from "@/lib/factions";
import { cellId, cellLabel } from "@/lib/map/layout";
import { roman } from "@/lib/roman";

export interface MonkFacts {
  /** start of the scored hour (ISO); the knell rang one hour later */
  hour: string;
  /** cells each Banner took this hour (absent when captures were not recorded, as in Season 0) */
  taken?: Partial<Record<FactionId, number>>;
  /** [winner, loser, cells] taken from another Banner */
  battles?: [FactionId, FactionId, number][];
  /** points scored this hour */
  points?: Partial<Record<FactionId, number>> | null;
  /** Banners that scored ×1.5 as the last of the season */
  outsider?: FactionId[];
  /** the most renowned player of the hour */
  best?: { wallet: string; faction: FactionId | null; renown: number } | null;
  /** the largest holder of each Banner */
  kings?: Partial<Record<FactionId, string>>;
  /** Kings that changed since the last chronicled hour */
  new_kings?: { faction: FactionId; wallet: string }[];
  /** the Banner ahead in the season */
  leader?: { faction: FactionId; points: number } | null;
  /** rule 12 (powers): Kings' bounties claimed this hour (the cell where the King stood) */
  bounty_claims?: { faction: FactionId; from: FactionId; king: string; x: number; y: number; renown: number }[];
  /** the Weekend Blitz that ended with this hour: its podium */
  blitz_podium?: { wallet: string; faction: FactionId | null; rank: number; renown: number }[];
  /** rule 12 (powers): war horns answered this hour */
  horns?: { faction: FactionId; x: number; y: number; rallied: number; hours: number }[];
  /** rule 12 (powers): the bounties posted for the next hour */
  bounties?: { faction: FactionId; wallet: string; cell: number; x: number; y: number }[];
}

export interface MonkEntry {
  hour: number;
  facts: MonkFacts;
}

/** "7xQ…f2" — wallets are always cut in the Chronicle. */
export const monkWallet = (w: string) => (w.length > 8 ? `${w.slice(0, 3)}…${w.slice(-2)}` : w);

const NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const ORDINAL = [
  "midnight", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth",
  "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "eighteenth", "nineteenth", "twentieth", "twenty-first",
  "twenty-second", "twenty-third",
];
/** a number in words up to twelve, in figures beyond (always the real number) */
const say = (n: number) => (Number.isInteger(n) && n >= 0 && n < NUMBERS.length ? NUMBERS[n] : n.toLocaleString("en-US"));
const fields = (n: number) => `${say(n)} field${n === 1 ? "" : "s"}`;
const name = (f: FactionId) => FACTION_BY_ID[f]?.name ?? f;
const pts = (v: number) => (Math.round(v * 100) / 100).toLocaleString("en-US");
const allowed = (w: string | undefined | null) => !!w && !EXCLUDED_WALLETS.includes(w);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The knell's hour (UTC) in words: "At the fifteenth hour", "At midnight". */
function opening(hourIso: string): string {
  const knell = new Date(Date.parse(hourIso) + 3_600_000).getUTCHours();
  return knell === 0 ? "At midnight" : `At the ${ORDINAL[knell]} hour`;
}

const SEIZED = ["took", "seized", "claimed"];
const WRESTED = ["wrested from", "torn from", "won from"];

export function monkLine(facts: MonkFacts): string {
  const variant = new Date(facts.hour).getUTCHours() % 3;
  const parts: string[] = [];

  // conquests: the Banner that took the most, and what it took from whom
  const taken = FACTION_IDS.map((f) => [f, facts.taken?.[f] ?? 0] as const)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || FACTION_IDS.indexOf(a[0]) - FACTION_IDS.indexOf(b[0]));
  const battles = (facts.battles ?? []).filter(([w, l, n]) => FACTION_BY_ID[w] && FACTION_BY_ID[l] && n > 0);
  if (facts.taken === undefined) {
    // captures not recorded (Season 0): say only who scored most this hour
    const top = FACTION_IDS.map((f) => [f, Number(facts.points?.[f] ?? 0)] as const)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1] || FACTION_IDS.indexOf(a[0]) - FACTION_IDS.indexOf(b[0]))[0];
    parts.push(top ? `${name(top[0])} scored most, with ${pts(top[1])} points` : "no Banner scored");
  } else if (taken.length) {
    const [top, n] = taken[0];
    let s = `${name(top)} ${SEIZED[variant]} ${fields(n)}`;
    const fromWhom = battles.filter(([w]) => w === top);
    if (fromWhom.length) {
      const [, loser, m] = fromWhom[0];
      s += m === n ? `, all ${WRESTED[variant]} ${name(loser)}` : `, ${say(m)} of them ${WRESTED[variant]} ${name(loser)}`;
    }
    if (taken.length > 1) {
      const [second, n2] = taken[1];
      s += `; ${name(second)} ${SEIZED[(variant + 1) % 3]} ${fields(n2)}`;
    }
    parts.push(s);
  } else {
    parts.push("no field changed hands");
  }

  const lines: string[] = [`${opening(facts.hour)}, ${parts.join("")}.`];

  if (facts.best && allowed(facts.best.wallet)) {
    const of = facts.best.faction ? ` of ${name(facts.best.faction)}` : "";
    lines.push(`Most renowned was ${monkWallet(facts.best.wallet)}${of}, with ${pts(facts.best.renown)} Renown.`);
  }
  const podium = (facts.blitz_podium ?? []).filter((p) => allowed(p.wallet));
  if (podium.length) {
    const who = podium.map((p) => `${monkWallet(p.wallet)}${p.faction && FACTION_BY_ID[p.faction] ? ` of ${name(p.faction)}` : ""} (${pts(p.renown)} Renown)`);
    lines.push(`The Blitz is over; first was ${who[0]}${who.length > 1 ? `, then ${who.slice(1).join(" and ")}` : ""}.`);
  }
  for (const h of facts.horns ?? []) {
    if (!FACTION_BY_ID[h.faction]) continue;
    lines.push(
      `The war horn of ${name(h.faction)} sounded over ${cellLabel(cellId(h.x, h.y))}; ${say(h.rallied)} answered, and the field scores double for them ${say(h.hours)} hours.`,
    );
  }
  for (const b of facts.bounty_claims ?? []) {
    if (!FACTION_BY_ID[b.faction] || !FACTION_BY_ID[b.from]) continue;
    const king = allowed(b.king) ? ` ${monkWallet(b.king)}` : "";
    lines.push(`${name(b.faction)} took ${cellLabel(cellId(b.x, b.y))} from under the King${king} of ${name(b.from)}, and shared the bounty of ${pts(b.renown)} Renown.`);
  }
  for (const k of facts.new_kings ?? []) {
    if (!FACTION_BY_ID[k.faction] || !allowed(k.wallet)) continue;
    lines.push(`A new King is hailed among ${name(k.faction)}: ${monkWallet(k.wallet)}.`);
  }
  const outsider = (facts.outsider ?? []).filter((f) => FACTION_BY_ID[f]);
  if (outsider.length === 1 && (facts.points?.[outsider[0]] ?? 0) > 0)
    lines.push(`${name(outsider[0])}, last of all, scored half again their due.`);
  if (facts.leader && FACTION_BY_ID[facts.leader.faction])
    lines.push(`${name(facts.leader.faction)} lead the realm with ${pts(facts.leader.points)} points.`);
  else lines.push("No Banner has yet scored.");

  return cap(lines.join(" "));
}

/**
 * The Banner an entry speaks of, for its escutcheon: the one that took the most fields, else the
 * one that scored most, else the most renowned player's, else the leader.
 */
export function monkBanner(facts: MonkFacts): FactionId | null {
  const most = (rec: Partial<Record<FactionId, number>> | null | undefined) =>
    FACTION_IDS.map((f) => [f, Number(rec?.[f] ?? 0)] as const)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1] || FACTION_IDS.indexOf(a[0]) - FACTION_IDS.indexOf(b[0]))[0]?.[0];
  const f = most(facts.taken) ?? most(facts.points) ?? facts.best?.faction ?? facts.leader?.faction ?? null;
  return f && FACTION_BY_ID[f] ? f : null;
}

/**
 * The knell's stamp in Roman numerals: "Hora XVII · Day III". The hour is the knell's (UTC), the
 * day counts from the season's opening (Day I = its first 24 hours); midnight is Hora XXIV.
 */
export function monkStamp(hourIso: string, seasonStart: number): string {
  const knell = Date.parse(hourIso) + 3_600_000;
  const h = new Date(knell).getUTCHours() || 24;
  const day = Math.max(1, Math.floor((knell - 1 - seasonStart) / 86_400_000) + 1);
  return `Hora ${roman(h)} · Day ${roman(day)}`;
}

/**
 * Posts one line on X, as the Monk. OFF by default (config MONK_X_ENABLED = false): until the
 * Monk's account exists this does nothing and returns false. When enabled it needs the server
 * variable MONK_X_BEARER_TOKEN (an OAuth 2.0 user-context token with tweet.write) and posts to
 * the X API v2. Server only: never import it from the browser.
 */
export async function postMonkLine(line: string, opts: { enabled: boolean; token?: string; fetchImpl?: typeof fetch }): Promise<boolean> {
  if (!opts.enabled || !opts.token) return false;
  const res = await (opts.fetchImpl ?? fetch)("https://api.x.com/2/tweets", {
    method: "POST",
    headers: { Authorization: `Bearer ${opts.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text: line.slice(0, 280) }),
  });
  if (!res.ok) throw new Error(`X post failed: ${res.status}`);
  return true;
}
