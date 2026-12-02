/**
 * Fortress names (rule 12): what a player may carve on a fortress for the seasons after. Checked
 * here before the database (which checks the length and letters again) and validated by the admin.
 */
export const FORTRESS_NAME_MAX = 24;

/** Roots refused anywhere in a name (after folding look-alike signs): insults, slurs, hate. */
const ROOTS = [
  "fuck", "shit", "cunt", "bitch", "whore", "slut", "nigg", "fagg", "retard", "nazi", "hitler", "kkk", "pussy",
  "penis", "vagin", "porn", "kike", "tranny", "salop", "encul", "connard", "connass", "bougnoul", "negre", "batard",
  "merde", "scam", "airdrop", "solana", "http", "www",
];
/** Words refused when standing alone (too short to search inside other words). */
const WORDS = [
  "ass", "fag", "pd", "nig", "coon", "con", "cul", "sol", "usd", "btc", "eth", "sex", "rape", "rapist", "pedo",
  "jew", "jews", "spic", "dick", "cock", "anal", "pute", "putes", "nique", "rug", "pump", "dump", "chink",
];

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5/g, "s")
    .replace(/7/g, "t")
    .replace(/@/g, "a")
    .replace(/\$/g, "s");

/** The name as it will be carved: trimmed, single spaces. */
export const cleanFortressName = (name: string) => name.trim().replace(/\s+/g, " ");

/** Why a name is refused, or null if it may go to the admin. */
export function fortressNameProblem(raw: string): string | null {
  const name = cleanFortressName(raw);
  if (name.length < 3 || name.length > FORTRESS_NAME_MAX) return `A name of 3 to ${FORTRESS_NAME_MAX} letters.`;
  if (!/^[A-Za-zÀ-ÖØ-öø-ÿ' -]+$/.test(name)) return "Letters, spaces, apostrophes and hyphens only.";
  const folded = fold(name);
  const joined = folded.replace(/[^a-z]/g, "");
  const words = folded.split(/[^a-z]+/).filter(Boolean);
  if (ROOTS.some((r) => joined.includes(r)) || words.some((w) => WORDS.includes(w))) return "The scribes will not carve that name.";
  return null;
}
