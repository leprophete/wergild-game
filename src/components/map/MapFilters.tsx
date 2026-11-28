"use client";

import type { MapFilter } from "@/lib/map/render";

type FilterId = Exclude<MapFilter, "all">;

const FILTERS: { id: FilterId; label: string; empty: string }[] = [
  { id: "mine", label: "My cells", empty: "You hold no cells right now" },
  { id: "contested", label: "Contested", empty: "No contested cells right now" },
  { id: "events", label: "Events", empty: "No event on the map right now" },
];

/**
 * Filter tabs: on the war strip, left of the news (larger screens), or in a row above the map. Clicking a filter toggles it: clicking the active one again turns it off
 * and the map goes back to normal. When nothing matches, the map is not dimmed and a
 * short note says so.
 */
export function MapFilters({
  value,
  onToggle,
  matches,
  dark = false,
}: {
  /** on the dark war strip: parchment words instead of a paper slip */
  dark?: boolean;
  value: MapFilter;
  onToggle: (f: FilterId) => void;
  /** cells matching the active filter */
  matches: number;
}) {
  const active = FILTERS.find((f) => f.id === value);
  return (
    <div className="relative flex min-w-0 items-center gap-2">
      {dark ? (
        // above the map: three paper bookmarks, the one on in red wax
        <div className="flex gap-2" role="group" aria-label="Map filters">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" onClick={() => onToggle(f.id)} aria-pressed={value === f.id} className="map-tab">
              {f.label}
            </button>
          ))}
        </div>
      ) : (
        // full screen, inside the frame: words underlined in ink on a slip of paper
        <div className="map-slip ink-tabs py-1 pl-5 pr-3" role="group" aria-label="Map filters">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" onClick={() => onToggle(f.id)} aria-pressed={value === f.id} className="ink-tab !text-[15px]">
              {f.label}
            </button>
          ))}
        </div>
      )}
      {active && matches === 0 && (
        <div
          role="status"
          className={`truncate font-book text-[15px] italic ${dark ? "text-parchment/75 max-md:absolute max-md:left-0 max-md:top-full max-md:z-30 max-md:mt-1.5 max-md:bg-charcoal/90 max-md:px-2 max-md:py-0.5" : "map-slip px-2 py-0.5 text-ink/80"}`}
        >
          {active.empty}
        </div>
      )}
    </div>
  );
}
