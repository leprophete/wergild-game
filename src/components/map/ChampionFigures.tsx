import type { RankId } from "@/lib/game/ranks";

/**
 * The Champion's figures, one per rank. PROVISIONAL: simple shapes, to be replaced by the final
 * drawings. Each is one SVG for all five Banners: the tabard and the shield take the Banner's
 * colour from the CSS variable --banner (set by the parent), the rest is ink, steel and gold.
 * A final drawing only has to keep `fill="var(--banner)"` on its tabard and shield.
 */
const INK = "#2a1f14";
const STEEL = "#8d8a84";
const SKIN = "#d9b48f";
const GOLD = "#c9a227";
const CLOTH = "#7a5a3a";

function Body({ hood, helm }: { hood?: boolean; helm?: "cap" | "kettle" | "great" }) {
  return (
    <g stroke={INK} strokeWidth="2" strokeLinejoin="round">
      {/* legs */}
      <path d="M50 112 L46 146 L56 146 L60 118 L64 146 L74 146 L70 112 Z" fill={helm ? STEEL : CLOTH} />
      {/* tabard, the Banner's colour */}
      <path d="M42 62 Q60 54 78 62 L82 116 Q60 122 38 116 Z" fill="var(--banner)" />
      <path d="M60 60 L60 118" stroke="rgba(0,0,0,0.25)" />
      {/* head */}
      <circle cx="60" cy="42" r="13" fill={SKIN} />
      {hood && <path d="M45 46 Q44 24 60 24 Q76 24 75 46 Q74 34 60 33 Q46 34 45 46 Z" fill={CLOTH} />}
      {helm === "cap" && <path d="M46 40 Q47 25 60 25 Q73 25 74 40 Z" fill={STEEL} />}
      {helm === "kettle" && <path d="M40 40 L80 40 L72 36 Q70 24 60 24 Q50 24 48 36 Z" fill={STEEL} />}
      {helm === "great" && (
        <>
          <rect x="46" y="26" width="28" height="30" rx="4" fill={STEEL} />
          <path d="M50 40 L70 40" strokeWidth="3" />
        </>
      )}
    </g>
  );
}

function Shield({ x, y, s = 1, charge }: { x: number; y: number; s?: number; charge?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} stroke={INK} strokeWidth="2" strokeLinejoin="round">
      <path d="M0 0 L26 0 L26 14 Q26 30 13 36 Q0 30 0 14 Z" fill="var(--banner)" />
      {charge && <path d="M13 6 L13 28 M5 14 L21 14" stroke={GOLD} strokeWidth="3" />}
    </g>
  );
}

function Serf() {
  return (
    <>
      {/* pitchfork */}
      <g stroke={INK} strokeWidth="2.5" fill="none">
        <path d="M90 30 L90 146" />
        <path d="M84 20 L84 32 Q90 36 96 32 L96 20 M90 20 L90 32" />
      </g>
      <Body hood />
    </>
  );
}

function Levy() {
  return (
    <>
      <g stroke={INK} strokeWidth="2.5">
        <path d="M92 10 L92 146" />
        <path d="M92 4 L97 16 L87 16 Z" fill={STEEL} />
      </g>
      <Body helm="cap" />
      <Shield x={24} y={76} s={0.8} />
    </>
  );
}

function ManAtArms() {
  return (
    <>
      <g stroke={INK} strokeWidth="2">
        <path d="M90 40 L96 110" strokeWidth="4" stroke={STEEL} />
        <path d="M84 104 L102 102" strokeWidth="3" />
      </g>
      <Body helm="kettle" />
      <Shield x={20} y={70} />
    </>
  );
}

function Knight() {
  return (
    <>
      <g stroke={INK} strokeWidth="2">
        <path d="M92 20 L98 112" strokeWidth="5" stroke={STEEL} />
        <path d="M84 106 L106 104" strokeWidth="3.5" />
      </g>
      <Body helm="great" />
      {/* plume */}
      <path d="M60 26 Q66 8 82 12 Q70 16 66 28 Z" fill="var(--banner)" stroke={INK} strokeWidth="1.5" />
      <Shield x={16} y={66} s={1.15} charge />
    </>
  );
}

function Lord() {
  return (
    <>
      {/* cloak */}
      <path d="M38 60 Q24 110 30 146 L90 146 Q96 110 82 60 Z" fill="#5a1f1f" stroke={INK} strokeWidth="2" />
      <Body helm="great" />
      <path d="M46 26 L50 18 L55 24 L60 16 L65 24 L70 18 L74 26 Z" fill={GOLD} stroke={INK} strokeWidth="1.5" />
      <Shield x={16} y={68} s={1.1} charge />
    </>
  );
}

function King() {
  return (
    <>
      <path d="M36 58 Q18 110 26 146 L94 146 Q102 110 84 58 Z" fill="#6b1414" stroke={INK} strokeWidth="2" />
      <path d="M30 140 L90 140" stroke="#efe4c8" strokeWidth="5" strokeDasharray="3 5" />
      <Body />
      {/* crown */}
      <path d="M45 30 L45 16 L52 23 L60 12 L68 23 L75 16 L75 30 Z" fill={GOLD} stroke={INK} strokeWidth="2" />
      {/* sceptre */}
      <g stroke={INK} strokeWidth="2">
        <path d="M92 30 L92 120" stroke={GOLD} strokeWidth="4" />
        <circle cx="92" cy="26" r="6" fill={GOLD} />
      </g>
      <Shield x={18} y={70} s={1.05} charge />
    </>
  );
}

const FIGURES: Record<RankId, () => React.ReactElement> = {
  serf: Serf,
  levy: Levy,
  "man-at-arms": ManAtArms,
  knight: Knight,
  lord: Lord,
  king: King,
};

/** No rank yet (under 1,000 tokens): a shadow of a figure. */
function Nobody() {
  return (
    <g opacity="0.35">
      <Body hood />
    </g>
  );
}

export function ChampionFigure({ rank, className = "" }: { rank: RankId | null; className?: string }) {
  const F = rank ? FIGURES[rank] : Nobody;
  return (
    <svg viewBox="0 0 120 150" className={className} aria-hidden>
      <ellipse cx="60" cy="146" rx="34" ry="4" fill="rgba(0,0,0,0.25)" />
      <F />
    </svg>
  );
}
