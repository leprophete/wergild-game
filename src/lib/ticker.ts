/**
 * One slow clock for everything that moves on the map page (the living map, the swaying banners):
 * all of them change in the SAME frame, so the page is recomposed at most 15 (or 30) times a
 * second, instead of 60 times for each CSS animation. A timer wakes one requestAnimationFrame per
 * frame; nothing runs while the tab is hidden or when nobody is subscribed.
 */
type Sub = { fps: number; fn: (t: number) => void };

const subs = new Set<Sub>();
let timer = 0;
let raf = 0;
let last = 0;
let listening = false;

function halt() {
  clearTimeout(timer);
  cancelAnimationFrame(raf);
  timer = raf = 0;
}

function schedule() {
  if (timer || raf || !subs.size || document.hidden) return;
  let fps = 0;
  for (const s of subs) fps = Math.max(fps, s.fps);
  const wait = Math.max(0, 1000 / fps - (performance.now() - last));
  timer = window.setTimeout(() => {
    timer = 0;
    raf = requestAnimationFrame(run);
  }, wait);
}

function run(t: number) {
  raf = 0;
  last = t;
  for (const s of [...subs]) s.fn(t);
  schedule();
}

export interface Ticket {
  /** frames a second this subscriber needs (the clock runs at the highest asked, 30 at most) */
  setFps(fps: number): void;
  stop(): void;
}

export function onTick(fps: number, fn: (t: number) => void): Ticket {
  if (!listening) {
    listening = true;
    document.addEventListener("visibilitychange", () => (document.hidden ? halt() : schedule()));
  }
  const s: Sub = { fps: Math.min(30, fps), fn };
  subs.add(s);
  schedule();
  return {
    setFps(f) {
      s.fps = Math.min(30, f);
    },
    stop() {
      subs.delete(s);
      if (!subs.size) halt();
    },
  };
}
