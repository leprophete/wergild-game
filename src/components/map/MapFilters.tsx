"use client";

import type { MapFilter } from "@/lib/map/render";

type FilterId = Exclude<MapFilter, "all">;

const FILTERS: { id: FilterId; label: string; empty: string }[] = [
  { id: "mine", label: "My cells", empty: "You hold no cells right now" },
  { id: "contested", label: "Contested", empty: "No contested cells right now" },
  { id: "events", label: "Events", empty: "No event on the map right now" },
];

/**
 * Filter bar, above the map (left). Clicking a filter toggles it: clicking the active one again turns it off
 * and the map goes back to normal. When nothing matches, the map is not dimmed and a
 * short note says so.
 */
export function MapFilters({
  value,
  onToggle,
  matches,
}: {
  value: MapFilter;
  onToggle: (f: FilterId) => void;
  /** cells matching the active filter */
  matches: number;
}) {
  const active = FILTERS.find((f) => f.id === value);
  return (
    <div className="relative flex min-w-0 items-center gap-2">
      <div className="flex gap-1 rounded-md border border-gold/30 bg-charcoal/85 p-1 shadow-lg backdrop-blur-sm" role="group" aria-label="Map filters">
        {FILTERS.map((f) => {
          const on = value === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => onToggle(f.id)}
              aria-pressed={on}
              className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                on ? "bg-gold text-charcoal" : "text-parchment/75 hover:bg-white/5 hover:text-parchment"
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>
      {active && matches === 0 && (
        <div role="status" className="truncate font-fell text-[13px] italic text-parchment/70 max-sm:absolute max-sm:left-0 max-sm:top-full max-sm:mt-1 max-sm:rounded-md max-sm:bg-charcoal/90 max-sm:px-2 max-sm:py-0.5">
          {active.empty}
        </div>
      )}
    </div>
  );
}
