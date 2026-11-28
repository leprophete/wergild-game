/* eslint-disable @next/next/no-img-element -- static cut-outs from the Chapel's artwork */
import type { Burn } from "@/data/burns";

/** 0 = cold embers, 1 = small fire (1–3 burns), 2 = medium (4–11), 3 = large (12+) */
export function fireLevel(burns: number): 0 | 1 | 2 | 3 {
  if (burns <= 0) return 0;
  if (burns <= 3) return 1;
  if (burns <= 11) return 2;
  return 3;
}

/** the fire's width at each step (the painting keeps its proportions): it grows with the burns */
const WIDTH = ["max-w-[210px]", "max-w-[230px]", "max-w-[265px]", "max-w-[300px]"] as const;
const GLOW = [0.3, 0.55, 0.8, 1] as const;
const LABEL = ["a fire waiting to be fed", "a small fire", "a steady fire", "a great fire"] as const;

/** how many sparks fly up at each step */
const SPARKS = [14, 18, 22, 28] as const;

/** a fixed pseudo-random sequence: the same sparks on the server and in the browser */
function sparks(n: number) {
  let seed = 7;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  return Array.from({ length: n }, () => ({
    left: 28 + rnd() * 44, // % of the fire's width, over the logs
    size: 3 + rnd() * 3,
    delay: rnd() * 6,
    dur: 3.2 + rnd() * 3,
    rise: 0.85 + rnd() * 0.35, // × the fire's height (the sparks leave it above the flames, into the space kept for them)
    dx1: (rnd() - 0.5) * 34,
    dx2: (rnd() - 0.5) * 60,
  }));
}

/**
 * The Brazier: the Chapel's illuminated fire (public/chapel/fire.webp), always shown whole: it grows
 * and brightens with the number of burns (before the first one, smaller and dimmer). It lives quietly:
 * the flames sway, a warm light flickers over them and on the stone behind, and sparks drift up from
 * the logs and fade. With reduced motion: the still painting and its glow, no sparks.
 */
export default function Brazier({ burns }: { burns: Burn[] }) {
  const level = fireLevel(burns.length);
  return (
    <div role="img" aria-label={`The fire: ${LABEL[level]}`} className="relative flex min-h-[300px] items-end justify-center overflow-hidden pt-[90px]">
      <span aria-hidden className="fire-glow" style={{ opacity: GLOW[level] }} />
      <span className={`fire-flicker relative block w-full ${WIDTH[level]} ${level === 0 ? "fire-dim" : ""}`}>
        <img src="/chapel/fire.webp" alt="" width={640} height={980} draggable={false} className="fire-sway relative block h-auto w-full" />
        {/* warm light dancing over the flames */}
        <span aria-hidden className="fire-light" />
        <span aria-hidden className="fire-light fire-light-2" />
        {/* sparks */}
        <span aria-hidden className="fire-sparks">
          {sparks(SPARKS[level]).map((k, i) => (
            <span
              key={i}
              className="fire-spark"
              style={
                {
                  left: `${k.left}%`,
                  width: `${k.size}px`,
                  height: `${k.size}px`,
                  animationDelay: `${-k.delay}s`,
                  animationDuration: `${k.dur}s`,
                  "--rise": k.rise,
                  "--dx1": `${k.dx1}px`,
                  "--dx2": `${k.dx2}px`,
                } as React.CSSProperties
              }
            />
          ))}
        </span>
      </span>
    </div>
  );
}
