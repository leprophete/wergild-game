"use client";

import { useEffect, useState } from "react";

/**
 * The site's one audio manager: the looping ambient music.
 * A module singleton, so it lives as long as the tab: client-side page changes never start a
 * second copy, and the music carries on from page to page.
 *
 *   ctx ─ music (0.25, faded) ─ master (mute: 0 / 1) ─ speakers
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
const MUSIC_URL = "/audio/ambient.mp3";
const MUSIC_VOLUME = 0.25;
const MUSIC_FADE_IN = 4;
const FADE = 1.2; // ducking (film, hidden tab)
const MUTE_FADE = 0.4;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicGain: GainNode | null = null;
let musicSrc: AudioBufferSourceNode | null = null;
let begun = false;
let musicWanted = false; // the music should sound, unless ducked
let muted = readMuted();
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
  master.gain.value = muted ? 0 : 1;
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

let musicLoading: Promise<void> | null = null;
function startMusic() {
  musicWanted = true;
  if (!musicLoading) {
    // lazily: the 2.5 MB file is only fetched now, after the first gesture
    musicLoading = decode(MUSIC_URL)
      .then((buf) => {
        if (!ctx || !musicGain) return;
        musicSrc = ctx.createBufferSource();
        musicSrc.buffer = buf;
        musicSrc.loop = true;
        musicSrc.connect(musicGain);
        musicSrc.start();
        applyMusicLevel(MUSIC_FADE_IN);
      })
      .catch((e) => console.warn("music: could not load", e instanceof Error ? e.message : e));
  } else applyMusicLevel(MUSIC_FADE_IN);
}

/** Starts the music. Call it from a click or key press (the browser allows sound from there). Later calls do nothing. */
export function beginSound() {
  if (begun || typeof window === "undefined") return;
  const a = ensureContext();
  if (!a) return;
  begun = true;
  void a.resume();
  startMusic();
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
  if (master) ramp(master, m ? 0 : 1, MUTE_FADE);
  for (const l of listeners) l(m);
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
    musicPlaying: !!musicSrc,
    music: musicGain?.gain.value,
    master: master?.gain.value,
    ducks: [...ducks],
  });
}
