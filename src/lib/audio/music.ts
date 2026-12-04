"use client";

import { useEffect, useState } from "react";

/**
 * The site's one audio manager: the looping music. Two tracks: the ambient music of the site, and
 * "Hushed Vespers" on the home title screen (setMusicTrack, crossfaded).
 * A module singleton, so it lives as long as the tab: client-side page changes never start a
 * second copy, and the music carries on from page to page.
 *
 *   ctx ─ track (crossfade) ─ music (0.25, faded) ─ master (mute: 0 / 1) ─ speakers
 *
 * - Nothing is created, fetched or played before the visitor's first click or key press on the
 *   site (browser autoplay rules): SoundToggle calls beginSound() then.
 * - The music is decoded once (fetch + decodeAudioData) and played by an AudioBufferSourceNode
 *   with loop = true: gapless, unlike <audio loop> with an mp3.
 * - It fades in over 4 s, and fades out/in (never a hard cut) for mute, the prologue film
 *   ("Watch the prologue" on the home page), and a hidden tab (then the context is suspended to save battery).
 * - Muted by default, until the visitor switches the sound on; the choice is remembered (localStorage).
 * The same mute silences the map's cues (src/lib/sound.ts): one sound switch for the whole site.
 */
const MUTED_KEY = "wergild.muted";
const VOLUME_KEY = "wergild.volume";
const TRACKS = { ambient: "/audio/ambient.mp3", title: "/audio/title.mp3" } as const;
export type MusicTrack = keyof typeof TRACKS;
const CROSSFADE = 2;
const MUSIC_VOLUME = 0.25;
const MUSIC_FADE_IN = 4;
const FADE = 1.2; // ducking (film, hidden tab)
const MUTE_FADE = 0.4;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicGain: GainNode | null = null;
/** the track that should sound, and the voices sounding (one, two while crossfading) */
let track: MusicTrack = "ambient";
const voices = new Map<MusicTrack, { gain: GainNode; src: AudioBufferSourceNode; stop?: ReturnType<typeof setTimeout> }>();
const buffers = new Map<MusicTrack, Promise<AudioBuffer>>();
let begun = false;
let musicWanted = false; // the music should sound, unless ducked
let muted = readMuted();
let volume = readVolume(); // the visitor's level, 0 to 1 (the master gain when not muted)
let suspendTimer: ReturnType<typeof setTimeout> | null = null;
const ducks = new Set<string>();
const listeners = new Set<(m: boolean) => void>();

/** Muted by default: the sound plays only once the visitor has switched it on (then remembered). */
function readMuted() {
  try {
    return typeof window === "undefined" || localStorage.getItem(MUTED_KEY) !== "0";
  } catch {
    return true;
  }
}

function readVolume() {
  try {
    const v = Number(localStorage.getItem(VOLUME_KEY));
    return typeof window === "undefined" || localStorage.getItem(VOLUME_KEY) === null || !Number.isFinite(v)
      ? 1
      : Math.min(1, Math.max(0, v));
  } catch {
    return 1;
  }
}

function ramp(g: GainNode, to: number, seconds: number) {
  if (!ctx) return;
  const t = ctx.currentTime;
  g.gain.cancelScheduledValues(t);
  g.gain.setValueAtTime(g.gain.value, t);
  g.gain.linearRampToValueAtTime(to, t + seconds);
}

function ensureContext() {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : volume;
  master.connect(ctx.destination);
  musicGain = ctx.createGain();
  musicGain.gain.value = 0;
  musicGain.connect(master);
  document.addEventListener("visibilitychange", onVisibility);
  return ctx;
}

async function decode(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return ctx!.decodeAudioData(await res.arrayBuffer());
}

/** The music's level: 0.25 when wanted and nothing ducks it, else 0. */
function applyMusicLevel(seconds: number) {
  if (!musicGain) return;
  ramp(musicGain, musicWanted && ducks.size === 0 ? MUSIC_VOLUME : 0, seconds);
}

/** The wanted track fades in (started from its beginning if it was not sounding); the others fade out. */
function playTrack(fadeIn: number) {
  if (!ctx || !musicGain) return;
  for (const [t, v] of voices) {
    if (t === track) continue;
    ramp(v.gain, 0, CROSSFADE);
    if (!v.stop)
      v.stop = setTimeout(() => {
        try {
          v.src.stop();
        } catch {
          /* already stopped */
        }
        v.src.disconnect();
        if (voices.get(t) === v) voices.delete(t);
      }, CROSSFADE * 1000 + 100);
  }
  const live = voices.get(track);
  if (live) {
    if (live.stop) clearTimeout(live.stop);
    live.stop = undefined;
    ramp(live.gain, 1, CROSSFADE);
    return;
  }
  const t = track;
  // lazily: a track is only fetched when it is first wanted, after the first gesture
  if (!buffers.has(t)) buffers.set(t, decode(TRACKS[t]));
  buffers
    .get(t)!
    .then((buf) => {
      if (!ctx || !musicGain || track !== t || voices.has(t)) return;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(musicGain);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(gain);
      src.start();
      voices.set(t, { gain, src });
      ramp(gain, 1, fadeIn);
    })
    .catch((e) => {
      buffers.delete(t);
      console.warn("music: could not load", e instanceof Error ? e.message : e);
    });
}

function startMusic() {
  musicWanted = true;
  applyMusicLevel(MUSIC_FADE_IN);
  playTrack(MUSIC_FADE_IN);
}

/** The track to play: "title" on the home title screen, "ambient" everywhere else. Crossfades. */
export function setMusicTrack(t: MusicTrack) {
  if (t === track) return;
  track = t;
  if (begun) playTrack(CROSSFADE);
}

/**
 * Starts the music. Call it from a click or key press (the browser allows sound from there).
 * Later calls do nothing. Returns true only for the call that really started it.
 */
export function beginSound() {
  if (begun || typeof window === "undefined") return false;
  const a = ensureContext();
  if (!a) return false;
  begun = true;
  void a.resume();
  startMusic();
  return true;
}

/** Fades the music out while `reason` holds (e.g. the prologue film plays). */
export function duckMusic(reason: string) {
  ducks.add(reason);
  applyMusicLevel(FADE);
}
export function unduckMusic(reason: string) {
  if (!ducks.delete(reason)) return;
  applyMusicLevel(FADE);
}

function onVisibility() {
  if (!ctx) return;
  if (suspendTimer) clearTimeout(suspendTimer);
  suspendTimer = null;
  if (document.hidden) {
    duckMusic("hidden");
    suspendTimer = setTimeout(() => void ctx?.suspend(), FADE * 1000 + 100);
  } else {
    void ctx.resume().then(() => unduckMusic("hidden"));
  }
}

export function isMuted() {
  return muted;
}

export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem(MUTED_KEY, m ? "1" : "0");
  } catch {
    /* storage blocked */
  }
  if (master) ramp(master, m ? 0 : volume, MUTE_FADE);
  for (const l of listeners) l(m);
}

/** The visitor's volume, 0 to 1: the music and the map's cues. */
export function getVolume() {
  return volume;
}

export function setVolume(v: number) {
  volume = Math.min(1, Math.max(0, v));
  try {
    localStorage.setItem(VOLUME_KEY, String(volume));
  } catch {
    /* storage blocked */
  }
  if (master && !muted) ramp(master, volume, 0.1);
}

export function useVolume(): [number, (v: number) => void] {
  const [v, set] = useState(1);
  useEffect(() => {
    volume = readVolume();
    set(volume);
  }, []);
  return [
    v,
    (x) => {
      setVolume(x);
      set(volume);
    },
  ];
}

export function useMuted(): [boolean, (m: boolean) => void] {
  const [m, set] = useState(true);
  useEffect(() => {
    muted = readMuted();
    set(muted);
    listeners.add(set);
    return () => {
      listeners.delete(set);
    };
  }, []);
  return [m, setMuted];
}

/**
 * Any later click or key press: if the context could not start (e.g. "Skip" by Escape, which
 * browsers do not count as a user gesture), it resumes now.
 */
export function nudgeSound() {
  if (ctx && ctx.state === "suspended" && !document.hidden) void ctx.resume();
}

// dev only: window.__wgAudio() shows the manager's state in the console
if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") {
  (window as unknown as { __wgAudio: () => object }).__wgAudio = () => ({
    state: ctx?.state ?? "none",
    begun,
    musicWanted,
    track,
    voices: [...voices.keys()],
    music: musicGain?.gain.value,
    master: master?.gain.value,
    ducks: [...ducks],
  });
}
