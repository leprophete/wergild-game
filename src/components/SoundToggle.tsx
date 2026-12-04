"use client";

import { useEffect, useRef } from "react";
import { beginSound, nudgeSound, useMuted, useVolume } from "@/lib/audio/music";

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
  const [volume, setVolume] = useVolume();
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
    <>
      {/* the volume, just left of the switch: music and the map's cues */}
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={Math.round(volume * 100)}
        onChange={(e) => {
          const v = Number(e.target.value) / 100;
          setVolume(v);
          if (v > 0 && muted) setMuted(false);
        }}
        aria-label="Volume"
        title="Volume"
        className="fixed bottom-[max(24px,calc(env(safe-area-inset-bottom)+10px))] right-[58px] z-[101] h-4 w-16 cursor-pointer appearance-none bg-transparent opacity-35 transition-opacity hover:opacity-90 focus-visible:opacity-90 active:opacity-90 max-md:right-[64px] max-md:bottom-[max(26px,calc(env(safe-area-inset-bottom)+14px))] [&::-webkit-slider-runnable-track]:h-px [&::-webkit-slider-runnable-track]:bg-[#c9a24b] [&::-webkit-slider-thumb]:-mt-[3px] [&::-webkit-slider-thumb]:h-[7px] [&::-webkit-slider-thumb]:w-[7px] [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[#e2c486] [&::-moz-range-track]:h-px [&::-moz-range-track]:bg-[#c9a24b] [&::-moz-range-thumb]:h-[7px] [&::-moz-range-thumb]:w-[7px] [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-[#e2c486]"
      />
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
    </>
  );
}
