"use client";

import { getVolume, isMuted } from "@/lib/audio/music";

/**
 * The map's sound cues (SPEC "Son"): drum roll on conquest, hunting horn
 * when an event begins, the knell at the end of a season, and one bell stroke at each hourly score.
 * One switch for all the site's sound: the corner toggle (SoundToggle, src/lib/audio/music.ts):
 * the cues play whenever the music is not muted. Most are synthesised with Web Audio; the church
 * bell (the knell and the single toll) is a recorded stroke, public/audio/bell.mp3. Browsers only
 * let it sound after the visitor's first click.
 */
export type Cue = "drum" | "horn" | "knell" | "toll" | "bell";

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function noise(a: AudioContext, seconds: number) {
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * seconds), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;
  return src;
}

function master(a: AudioContext, volume: number) {
  const g = a.createGain();
  g.gain.value = volume * getVolume();
  g.connect(a.destination);
  return g;
}

/** A short war-drum roll ending on a heavy stroke. */
function drum(a: AudioContext, t: number) {
  const out = master(a, 0.5);
  const hits = [0, 0.09, 0.17, 0.24, 0.3, 0.36, 0.5];
  hits.forEach((dt, i) => {
    const last = i === hits.length - 1;
    const o = a.createOscillator();
    o.type = "sine";
    const t0 = t + dt;
    o.frequency.setValueAtTime(last ? 95 : 140, t0);
    o.frequency.exponentialRampToValueAtTime(last ? 45 : 70, t0 + 0.2);
    const g = a.createGain();
    g.gain.setValueAtTime(last ? 1 : 0.35 + i * 0.07, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + (last ? 0.55 : 0.16));
    o.connect(g).connect(out);
    o.start(t0);
    o.stop(t0 + 0.6);
    const s = noise(a, 0.08);
    const hp = a.createBiquadFilter();
    hp.type = "lowpass";
    hp.frequency.value = 900;
    const gs = a.createGain();
    gs.gain.setValueAtTime(0.25, t0);
    gs.gain.exponentialRampToValueAtTime(0.001, t0 + 0.07);
    s.connect(hp).connect(gs).connect(out);
    s.start(t0);
  });
}

/** A hunting horn: two brassy notes, a fifth apart. */
function horn(a: AudioContext, t: number) {
  const out = master(a, 0.18);
  const notes: [number, number, number][] = [
    [0, 0.42, 233.08],
    [0.48, 0.9, 349.23],
  ];
  for (const [dt, len, f] of notes) {
    const t0 = t + dt;
    const lp = a.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(600, t0);
    lp.frequency.linearRampToValueAtTime(2200, t0 + 0.12);
    lp.frequency.linearRampToValueAtTime(1300, t0 + len);
    const g = a.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(1, t0 + 0.07);
    g.gain.setValueAtTime(1, t0 + len - 0.12);
    g.gain.linearRampToValueAtTime(0, t0 + len);
    for (const det of [-4, 4]) {
      const o = a.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(lp);
      o.start(t0);
      o.stop(t0 + len + 0.05);
    }
    lp.connect(g).connect(out);
  }
}

/** The recorded church bell stroke, fetched once, when first needed. */
let bellStroke: Promise<AudioBuffer> | null = null;
function loadBellStroke(a: AudioContext) {
  bellStroke ??= fetch("/audio/bell.mp3")
    .then((r) => {
      if (!r.ok) throw new Error(`bell: HTTP ${r.status}`);
      return r.arrayBuffer();
    })
    .then((b) => a.decodeAudioData(b))
    .catch((e) => {
      bellStroke = null;
      throw e;
    });
  return bellStroke;
}

/** One stroke of the recorded bell at `level` (0 to 1, before the visitor's volume). */
function stroke(a: AudioContext, buf: AudioBuffer, t: number, level: number) {
  const src = a.createBufferSource();
  src.buffer = buf;
  src.connect(master(a, level));
  src.start(t);
}

/** The hourly score: one stroke of a small bell (brighter and shorter than the knell). */
function bell(a: AudioContext, t: number) {
  const out = master(a, 0.16);
  const partials: [number, number, number][] = [
    [1, 1, 2.6],
    [2, 0.5, 1.8],
    [2.4, 0.35, 1.4],
    [3, 0.25, 1.1],
    [4.2, 0.15, 0.7],
  ];
  for (const [m, amp, decay] of partials) {
    const o = a.createOscillator();
    o.type = "sine";
    o.frequency.value = 523.25 * m;
    const g = a.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(amp, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0008, t + decay);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + decay + 0.1);
  }
}

const lastPlayed: Partial<Record<Cue, number>> = {};

/** Plays a cue unless the site is muted (and not the same cue within the last second). */
export function play(cue: Cue) {
  if (isMuted()) return;
  // before the visitor's first click the browser would refuse the sound anyway: don't try
  if (typeof navigator !== "undefined" && navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  const a = audio();
  if (!a) return;
  const now = performance.now();
  if (now - (lastPlayed[cue] ?? 0) < 1000) return;
  lastPlayed[cue] = now;
  const t = a.currentTime + 0.02;
  if (cue === "knell" || cue === "toll") {
    // the recorded bell: one soft stroke on entering the site (toll), three firmer ones for the knell
    loadBellStroke(a)
      .then((buf) => {
        const t0 = a.currentTime + 0.02;
        if (cue === "toll") stroke(a, buf, t0, 0.3);
        else [0.65, 0.6, 0.55].forEach((level, k) => stroke(a, buf, t0 + k * 3.2, level));
      })
      .catch((e) => console.warn("bell: could not load", e instanceof Error ? e.message : e));
    return;
  }
  ({ drum, horn, bell })[cue](a, t);
}
