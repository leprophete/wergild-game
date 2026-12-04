"use client";

import type { MapFilter } from "@/lib/map/render";
import type { FrameBox } from "./MapCanvas";

type FilterId = Exclude<MapFilter, "all">;

/** The map's filters as fabric bookmarks: wine, slate, green (SPEC, "L'écran carte en détail"). */
const RIBBONS: { id: FilterId; label: string; color: string; empty: string }[] = [
  { id: "mine", label: "My cells", color: "#6E1F23", empty: "You hold no cells right now" },
  { id: "contested", label: "Contested", color: "#2F4558", empty: "No contested cells right now" },
  { id: "events", label: "Events", color: "#2E4A34", empty: "No event on the map right now" },
];

/** where each ribbon hangs, from the frame's centre, in frame widths: two left of the cartouche, one right */
const AT = [-0.25, -0.18, 0.18];
/** the top of a ribbon tucks this far behind the frame's bottom edge (CSS px) */
const TUCK = 16;

interface Props {
  value: MapFilter;
  onToggle: (f: FilterId) => void;
  /** cells matching the active filter */
  matches: number;
}

/**
 * Larger screens: three narrow ribbons hanging from the bottom of the map's frame, like bookmarks
 * coming out of the book. They start behind the frame (the canvas is drawn over them) and hang
 * ~120 px below it; the one on hangs 18 px lower. Placed with the frame's box (MapCanvas onFrameRect).
 */
export function MapRibbons({ frame, ...p }: Props & { frame: FrameBox }) {
  const fw = frame.right - frame.left;
  const cx = (frame.left + frame.right) / 2;
  const active = RIBBONS.find((r) => r.id === p.value);
  return (
    <>
      <div role="group" aria-label="Map filters">
        {RIBBONS.map((r, i) => (
          <button
            key={r.id}
            type="button"
            onClick={() => p.onToggle(r.id)}
            aria-pressed={p.value === r.id}
            className="ribbon"
            style={{ left: Math.round(cx + AT[i] * fw - 26), top: frame.bottom - TUCK, "--cloth": r.color } as React.CSSProperties}
          >
            <span className="ribbon-cloth">
              <span className="ribbon-label">{r.label}</span>
            </span>
          </button>
        ))}
      </div>
      {active && p.matches === 0 && (
        <p
          role="status"
          className="pointer-events-none absolute z-[1] -translate-x-1/2 whitespace-nowrap font-book text-[15px] italic text-parchment/75"
          style={{ left: cx, top: frame.bottom + 14 }}
        >
          {active.empty}
        </p>
      )}
    </>
  );
}

/** Phones: a row of three short ribbon tabs under the map. */
export function MapRibbonTabs(p: Props & { children?: React.ReactNode }) {
  const active = RIBBONS.find((r) => r.id === p.value);
  return (
    <div className="px-3">
      <div className="flex items-start gap-2" role="group" aria-label="Map filters">
        {RIBBONS.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => p.onToggle(r.id)}
            aria-pressed={p.value === r.id}
            className="ribbon ribbon-tab"
            style={{ "--cloth": r.color } as React.CSSProperties}
          >
            <span className="ribbon-cloth">
              <span className="ribbon-label">{r.label}</span>
            </span>
          </button>
        ))}
        <div className="ml-auto pt-1">{p.children}</div>
      </div>
      {active && p.matches === 0 && (
        <p role="status" className="mt-2 font-book text-[15px] italic text-parchment/75">
          {active.empty}
        </p>
      )}
    </div>
  );
}
