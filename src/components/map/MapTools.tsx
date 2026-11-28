"use client";

/** The capture for X: on the war strip's right end (or the phone row above the map). (Sound: the site-wide toggle, SoundToggle.) */
export function MapTools({ onCapture }: { onCapture: () => void }) {
  const btn = "grid h-8 w-9 place-items-center rounded-sm border border-gold/35 text-parchment/80 hover:border-gold hover:text-gold";
  return (
    <div className="flex shrink-0 gap-1.5">
      <button className={btn} onClick={onCapture} aria-label="Capture the map to share on X" title="Capture the map">
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
          <path d="M4 8h3l1.6-2.4h6.8L17 8h3v11H4z" />
          <circle cx="12" cy="13.2" r="3.4" />
        </svg>
      </button>
    </div>
  );
}
