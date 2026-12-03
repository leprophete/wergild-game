"use client";

import { useEffect, useRef } from "react";
import { beginSound, nudgeSound, useMuted } from "@/lib/audio/music";

/**
 * The site's one sound switch, in the bottom-right corner of every page: the music and the map's
 * cues (src/lib/sound.ts)
 * (src/lib/audio/music.ts). Mounted once in the root layout, so it survives page changes.
 * 44 px on phones (easy to tap).
 *
 * The visitor's first click or key press anywhere starts the music (never before: browsers only
 * allow sound after a user gesture).
 */
export default function SoundToggle() {
  const [muted, setMuted] = useMuted();
  // the sound was saved as "on" but silent until a gesture: the click that starts it must not also switch it off
  const startedNow = useRef(false);

  useEffect(() => {
    const onGesture = () => {
      startedNow.current = beginSound(); // once; later calls do nothing
      nudgeSound();
    };
    window.addEventListener("pointerdown", onGesture, true);
    window.addEventListener("keydown", onGesture, true);
    return () => {
      window.removeEventListener("pointerdown", onGesture, true);
      window.removeEventListener("keydown", onGesture, true);
    };
  }, []);

  return (
    <button
      type="button"
      onClick={() => {
        if (startedNow.current && !muted) {
          startedNow.current = false; // this very click woke the music, which is already on
          return;
        }
        setMuted(!muted);
      }}
      className="sound-toggle"
      aria-label={muted ? "Sound off: switch on" : "Sound on: switch off"}
      aria-pressed={muted}
      title={muted ? "Sound off" : "Sound on"}
    >
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
        <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" stroke="none" />
        {muted ? <path d="M16 9l5 6M21 9l-5 6" /> : <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" />}
      </svg>
    </button>
  );
}
