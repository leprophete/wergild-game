"use client";

import type { FeedEntry } from "@/lib/map/state";
import { useNow } from "@/lib/useNow";

const ago = (ms: number) => {
  const m = Math.floor(ms / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  return `${Math.floor(m / 60)} h ago`;
};

/** Discreet activity feed, written with the quill, bottom-left of the map. */
export function ActivityFeed({ entries }: { entries: FeedEntry[] }) {
  const now = useNow(30_000);
  return (
    <div className="pointer-events-none absolute bottom-4 left-11 z-10 max-w-[min(72vw,320px)] md:left-[68px]">
      <ul className="space-y-0.5 rounded-sm bg-parchment/80 px-3 py-2 shadow-[0_2px_10px_rgba(0,0,0,0.5)] backdrop-blur-[1px]">
        {entries.slice(0, 4).map((e, i) => (
          <li
            key={e.id}
            className={`font-book text-[13px] leading-snug text-ink ${i === 0 ? "feed-new" : ""} ${i > 1 ? "hidden md:block" : ""}`}
            style={{ opacity: 1 - i * 0.18 }}
          >
            {e.text}
            <span className="ml-1.5 text-[11px] italic text-ink/55" suppressHydrationWarning>
              · {ago(now - e.at)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The war's last five events, in one line under the map ("The Goblins took E-8 · 3 min ago"),
 * newest first, separated by small fleurons; wraps on narrow screens.
 */
export function WarFeed({ entries, className = "" }: { entries: FeedEntry[]; className?: string }) {
  const now = useNow(30_000);
  if (!entries.length) return null;
  return (
    <ol aria-label="Latest events" className={`flex flex-col items-center gap-y-1 px-3 font-book text-[15px] leading-snug md:flex-row md:flex-wrap md:justify-center md:gap-x-4 ${className}`}>
      {entries.slice(0, 5).map((e, i) => (
        <li key={e.id} className={`whitespace-nowrap ${i === 0 ? "feed-new text-parchment" : "text-parchment/70"}`}>
          {i > 0 && <span aria-hidden className="mr-4 hidden text-gold/50 md:inline">❧</span>}
          {e.text}
          <span className="ml-1.5 text-[13px] italic text-parchment/45" suppressHydrationWarning>
            · {ago(now - e.at)}
          </span>
        </li>
      ))}
    </ol>
  );
}
