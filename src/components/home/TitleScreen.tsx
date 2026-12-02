"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { BUY_URL, TOKENS_PER_SOLDIER } from "@config/game";
import { isMuted, setMusicTrack } from "@/lib/audio/music";
import { coverRect, type PxBox } from "@/lib/coverRect";
import s from "./TitleScreen.module.css";

/* eslint-disable @next/next/no-img-element */

/**
 * The grimoire in the video, as fractions of the VIDEO's width and height (not the screen's).
 * Open the home with ?debug=hotspot to see this zone in red and line it up with the book.
 */
export const BOOK_HOTSPOT = { x: 0.17, y: 0.45, w: 0.26, h: 0.35 } as const;

/** object-position of the video, as fractions: centred on desktop; on phones, pulled left so the book stays in view. */
const POS_DESKTOP = [0.5, 0.5] as const;
const POS_MOBILE = [0.18, 0.5] as const;
/** keep in step with the classes `object-[18%_50%] md:object-center` below */
const FIT = "absolute inset-0 h-full w-full object-cover object-[18%_50%] md:object-center";
const MOBILE_QUERY = "(max-width: 767px)";
const STILL_QUERY = "(prefers-reduced-motion: reduce)";

/** the cinematic plays once per browser session; after that, "Enter the war" is only the flash */
const SEEN_KEY = "wergild.cinematic";
const FLASH_COLOR = "#FFE9C2";
const FLASH_MS = 250;
/** prefers-reduced-motion: a plain gold fade instead */
const STILL_FADE_MS = 450;
const UI_FADE_MS = 300;
/** the dive lasts 5 s: if it has not ended well after that (stalled, no data), go on anyway */
const DIVE_GIVE_UP_MS = 9000;

type Router = ReturnType<typeof useRouter>;
type Phase = "idle" | "leaving" | "dive";

let flashing = false;

/**
 * A full-screen flash of warm light, then the map, which comes out of that same light.
 * The veil is added to <body>, outside React, so it stays on screen while the page changes.
 * Never blocks: if the map has not come after 8 s, a plain page load takes over.
 */
function flashTo(router: Router, href: string, ms: number) {
  if (flashing) return;
  flashing = true;
  const veil = document.createElement("div");
  veil.setAttribute("aria-hidden", "true");
  Object.assign(veil.style, {
    position: "fixed",
    inset: "0",
    zIndex: "300",
    background: FLASH_COLOR,
    opacity: "0",
    pointerEvents: "none",
    transition: `opacity ${ms}ms ease-out`,
  });
  document.body.appendChild(veil);
  void veil.offsetWidth; // start the transition from 0
  veil.style.opacity = "1";
  window.setTimeout(() => {
    router.push(href);
    const start = performance.now();
    const fadeOut = () => {
      veil.style.transition = "opacity 700ms ease-in";
      veil.style.opacity = "0";
      window.setTimeout(() => {
        veil.remove();
        flashing = false;
      }, 750);
    };
    const wait = () => {
      if (location.pathname === href) {
        // two frames for the map to paint under the veil
        requestAnimationFrame(() => requestAnimationFrame(() => window.setTimeout(fadeOut, 120)));
      } else if (performance.now() - start > 8000) {
        location.assign(href);
      } else window.setTimeout(wait, 50);
    };
    wait();
  }, ms);
}

/** The HEVC HDR file first (browsers that cannot play it skip it), then the H.264 one. Phones: the 1280 px versions. */
function Sources({ name, mobile }: { name: "loop" | "dive"; mobile: boolean }) {
  const m = mobile ? "-mobile" : "";
  return (
    <>
      <source src={`/hero/chapel-${name}-hdr${m}.mp4`} type='video/mp4; codecs="hvc1"' />
      <source src={`/hero/chapel-${name}${m}.mp4`} type="video/mp4" />
    </>
  );
}

function Flame() {
  return (
    <svg viewBox="0 0 10 16" aria-hidden>
      <defs>
        <radialGradient id="title-flame" cx="50%" cy="72%" r="60%">
          <stop offset="0" stopColor="#fff6d8" />
          <stop offset="0.45" stopColor="#f6c25a" />
          <stop offset="1" stopColor="#c2551b" />
        </radialGradient>
      </defs>
      <path d="M5 0.5C6.2 3.6 9.4 6.2 9.4 10.2A4.4 4.4 0 0 1 0.6 10.2C0.6 7.6 2.2 6.4 3 4.6C3.4 6 4 6.8 4.8 7.2C4.6 4.8 4.4 2.6 5 0.5Z" fill="url(#title-flame)" />
    </svg>
  );
}

/** A menu entry's label: pale, and on hover or keyboard focus a gold copy fades in over it, with a flame on its left. */
function Label({ children }: { children: string }) {
  return (
    <span className="relative inline-block">
      <span aria-hidden className={s.flame}>
        <Flame />
      </span>
      <span className="text-parchment/75">{children}</span>
      <span aria-hidden className={s.itemGold}>
        {children}
      </span>
    </span>
  );
}

const ITEM = `${s.item} block py-1 font-display text-[21px] tracking-[0.2em] [text-shadow:0_2px_4px_rgba(0,0,0,0.9)] md:text-[clamp(22px,2vw,32px)] md:tracking-[0.24em]`;
const SMALL = `${s.item} font-book text-[17px] text-parchment/70 [text-shadow:0_1px_3px_rgba(0,0,0,0.9)]`;

/**
 * The home page's first screen, a video-game title screen: the chapel's living video, the
 * $WERGILD logo, the main menu, "Press any key". Clicking the book (or Enter the war, a key, Enter)
 * plays the cinematic: the knell, the menu fades, the camera rises over the book as it opens,
 * a flash of light, the map.
 */
export default function TitleScreen() {
  const router = useRouter();
  const section = useRef<HTMLElement>(null);
  const media = useRef<HTMLDivElement>(null);
  const loop = useRef<HTMLVideoElement>(null);
  const dive = useRef<HTMLVideoElement>(null);
  const menu = useRef<HTMLElement>(null);
  /** read in the browser after mount: the server cannot know the screen or the session */
  const [env, setEnv] = useState<{ mobile: boolean; still: boolean; seen: boolean; debug: boolean } | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [cinematic, setCinematic] = useState(false);
  const [spot, setSpot] = useState<PxBox | null>(null);
  const [hot, setHot] = useState(false);
  const phaseRef = useRef<Phase>("idle");
  phaseRef.current = phase;
  const busy = useRef(false);
  const gone = useRef(false);
  const diveBroken = useRef(false);
  const timers = useRef<number[]>([]);
  const onScreen = useRef(true);

  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem(SEEN_KEY) === "1";
    } catch {
      /* storage blocked: play it */
    }
    setEnv({
      mobile: window.matchMedia(MOBILE_QUERY).matches,
      still: window.matchMedia(STILL_QUERY).matches,
      seen,
      debug: new URLSearchParams(location.search).get("debug") === "hotspot",
    });
    router.prefetch("/map");
    const pending = timers.current;
    return () => {
      gone.current = true;
      pending.forEach((t) => window.clearTimeout(t));
    };
  }, [router]);

  // the book's zone on screen: the video's fractions, through the cover crop, on every resize
  useEffect(() => {
    const box = media.current;
    if (!box) return;
    const mq = window.matchMedia(MOBILE_QUERY);
    const v = loop.current;
    const measure = () => {
      const pic = v && v.videoWidth ? { width: v.videoWidth, height: v.videoHeight } : { width: 1920, height: 1080 };
      setSpot(coverRect({ width: box.clientWidth, height: box.clientHeight }, pic, mq.matches ? POS_MOBILE : POS_DESKTOP, BOOK_HOTSPOT));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    mq.addEventListener("change", measure);
    v?.addEventListener("loadedmetadata", measure);
    return () => {
      ro.disconnect();
      mq.removeEventListener("change", measure);
      v?.removeEventListener("loadedmetadata", measure);
    };
  }, [env]);

  // "Hushed Vespers" while the title screen is shown (once the sound is on); the site's ambient
  // music again as soon as the visitor enters, or leaves this page
  useEffect(() => {
    setMusicTrack("title");
    return () => setMusicTrack("ambient");
  }, []);

  // the loop starts muted; it rests when the tab is hidden or the title screen is scrolled away
  useEffect(() => {
    const l = loop.current;
    const d = dive.current;
    if (l) {
      l.muted = true;
      void l.play().catch(() => {});
    }
    // a video that cannot load at all (no source left): the cinematic is skipped, never stuck
    const broken = () => {
      if (d && d.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) diveBroken.current = true;
    };
    d?.addEventListener("error", broken, true);
    const resume = () => {
      if (document.hidden) return;
      if (phaseRef.current === "dive") void d?.play().catch(() => {});
      else if (onScreen.current && phaseRef.current === "idle") void l?.play().catch(() => {});
    };
    const onVisibility = () => {
      if (document.hidden) {
        l?.pause();
        d?.pause();
      } else resume();
    };
    document.addEventListener("visibilitychange", onVisibility);
    const io = new IntersectionObserver(
      ([e]) => {
        onScreen.current = e.intersectionRatio >= 0.5;
        if (onScreen.current) resume();
        else if (phaseRef.current === "idle") l?.pause();
      },
      { threshold: [0, 0.5, 1] },
    );
    if (section.current) io.observe(section.current);
    return () => {
      d?.removeEventListener("error", broken, true);
      document.removeEventListener("visibilitychange", onVisibility);
      io.disconnect();
    };
  }, [env]);

  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(
      window.setTimeout(() => {
        if (!gone.current) fn();
      }, ms),
    );
  }, []);

  const toMap = useCallback(
    (ms = FLASH_MS) => {
      timers.current.forEach((t) => window.clearTimeout(t));
      timers.current = [];
      busy.current = true;
      flashTo(router, "/map", ms);
    },
    [router],
  );

  /** The book, Enter the war, a key, Enter: the cinematic the first time, else the flash only. */
  const enter = useCallback(() => {
    if (busy.current || !env) return;
    busy.current = true;
    window.scrollTo({ top: 0 });
    setPhase("leaving");
    if (env.still) return toMap(STILL_FADE_MS);
    const d = dive.current;
    if (env.seen || diveBroken.current || !d) return toMap();

    try {
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* storage blocked */
    }
    setCinematic(true);
    setMusicTrack("ambient");
    if (!isMuted()) {
      const knell = new Audio("/sfx/knell.mp3");
      knell.volume = 0.8;
      void knell.play().catch(() => {}); // no file yet, or refused: silence
    }
    // the menu has faded: the dive crossfades over the loop
    later(() => {
      d.currentTime = 0;
      d.play()
        .then(() => {
          if (gone.current) return;
          setPhase("dive");
          later(() => loop.current?.pause(), UI_FADE_MS + 50);
        })
        .catch(() => toMap());
      later(() => toMap(), DIVE_GIVE_UP_MS);
    }, UI_FADE_MS);
  }, [env, later, toMap]);

  // keyboard: arrows walk the menu, Enter or any other key enters, Escape skips the cinematic
  useEffect(() => {
    if (!env) return;
    const ignored = new Set(["Tab", "Shift", "Control", "Alt", "Meta", "CapsLock", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End", "ContextMenu", "NumLock", "ScrollLock", "Fn", "Dead", "Unidentified", "AudioVolumeUp", "AudioVolumeDown", "AudioVolumeMute"]);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (busy.current && phaseRef.current !== "idle") {
          e.preventDefault();
          toMap();
        }
        return;
      }
      if (busy.current || e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!onScreen.current) return;
      const target = e.target as Element | null;
      if (target?.closest?.("input, textarea, select, [contenteditable], dialog")) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const items = [...(menu.current?.querySelectorAll<HTMLElement>("[data-menu-item]") ?? [])];
        if (!items.length) return;
        e.preventDefault();
        const i = items.indexOf(document.activeElement as HTMLElement);
        const step = e.key === "ArrowDown" ? 1 : -1;
        const next = i < 0 ? (step > 0 ? 0 : items.length - 1) : (i + step + items.length) % items.length;
        items[next].focus();
        return;
      }
      if (ignored.has(e.key) || /^F\d+$/.test(e.key)) return;
      // Enter or Space on a focused link or button: that control acts, not "any key"
      const focused = document.activeElement;
      if ((e.key === "Enter" || e.key === " ") && focused && focused !== document.body && focused.matches("a, button, [tabindex]")) return;
      e.preventDefault();
      enter();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [env, enter, toMap]);

  const idle = phase === "idle";
  const showHot = hot && idle;

  return (
    <section ref={section} aria-label="$WERGILD" className="relative h-[100svh] min-h-[560px] w-full overflow-hidden bg-black text-parchment">
      {/* the scene: full screen on desktop; on phones, the top of the screen, the menu under it */}
      <div ref={media} className="absolute inset-x-0 top-0 h-[62svh] md:inset-0 md:h-full">
        <img src="/hero/chapel-poster.jpg" alt="" draggable={false} className={FIT} />
        {env && !env.still && (
          <video ref={loop} className={FIT} autoPlay muted loop playsInline preload="auto" poster="/hero/chapel-poster.jpg" aria-hidden tabIndex={-1}>
            <Sources name="loop" mobile={env.mobile} />
          </video>
        )}
        {/* the dive, loaded from the start (hidden) so it plays at once */}
        {env && !env.still && !env.seen && (
          <video
            ref={dive}
            className={`${FIT} transition-opacity duration-300 ease-out ${phase === "dive" ? "opacity-100" : "opacity-0"}`}
            muted
            playsInline
            preload="auto"
            aria-hidden
            tabIndex={-1}
            onEnded={() => toMap()}
          >
            <Sources name="dive" mobile={env.mobile} />
          </video>
        )}
        <div aria-hidden className={`${s.vignette} transition-opacity duration-300 ${phase === "dive" ? "opacity-0" : ""}`} />

        {spot && (
          <>
            <div
              aria-hidden
              data-on={showHot}
              className={s.halo}
              style={{ left: spot.left - spot.width * 0.25, top: spot.top - spot.height * 0.3, width: spot.width * 1.5, height: spot.height * 1.5 }}
            />
            <span
              aria-hidden
              data-on={showHot}
              className={`${s.tip} whitespace-nowrap rounded border border-gold/50 bg-black/75 px-3 py-1 font-book text-[17px] italic text-[#f0dcae]`}
              style={{ left: spot.left + spot.width / 2, top: Math.max(8, spot.top - 44) }}
            >
              Open the grimoire
            </span>
            <button
              type="button"
              aria-label="Open the grimoire"
              disabled={!idle}
              onClick={enter}
              onPointerEnter={() => setHot(true)}
              onPointerLeave={() => setHot(false)}
              onFocus={() => setHot(true)}
              onBlur={() => setHot(false)}
              className={`absolute cursor-pointer rounded-[4px] focus:outline-none ${env?.debug ? "border-2 border-red-500 bg-red-600/30" : ""}`}
              style={{ left: spot.left, top: spot.top, width: spot.width, height: spot.height }}
            >
              {env?.debug && (
                <span className="absolute left-0 top-full mt-1 whitespace-nowrap bg-black/80 px-2 py-1 font-book text-[15px] not-italic text-red-300">
                  BOOK_HOTSPOT x {BOOK_HOTSPOT.x} · y {BOOK_HOTSPOT.y} · w {BOOK_HOTSPOT.w} · h {BOOK_HOTSPOT.h}
                </span>
              )}
            </button>
          </>
        )}
      </div>

      {/* the words over the scene; they fade out when the cinematic begins */}
      <div inert={!idle} className={`transition-opacity duration-300 ease-out ${idle ? "" : "opacity-0"}`}>
        <header className="absolute left-5 right-5 top-[max(20px,env(safe-area-inset-top))] md:left-[5vw] md:right-auto md:top-[6vh] md:max-w-[540px]">
          <h1 className={`${s.logo} font-display text-[clamp(40px,5.4vw,84px)] font-bold leading-none tracking-[0.08em] text-gold`}>$WERGILD</h1>
          <p className="mt-3 max-w-[40ch] font-book text-[17px] italic leading-snug text-parchment/90 [text-shadow:0_1px_3px_rgba(0,0,0,0.95)] md:text-[clamp(17px,1.35vw,22px)]">
            {TOKENS_PER_SOLDIER.toLocaleString("en-US")} $WERGILD = 1 soldier. Hold the land. Sell, and your land rots.
          </p>
        </header>

        <nav
          ref={menu}
          aria-label="Main menu"
          className="absolute inset-x-0 bottom-[calc(max(12px,env(safe-area-inset-bottom))+58px)] flex flex-col items-center gap-2.5 text-center md:inset-x-auto md:bottom-auto md:right-[7vw] md:top-1/2 md:-translate-y-1/2 md:items-end md:gap-6 md:text-right"
        >
          <a
            href="/map"
            data-no-turn
            data-menu-item
            onClick={(e) => {
              if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              enter();
            }}
            className={ITEM}
          >
            <Label>ENTER THE WAR</Label>
          </a>
          <Link href="/rules" data-menu-item className={ITEM}>
            <Label>THE RULES</Label>
          </Link>
          <Link href="/chronicle" data-menu-item className={ITEM}>
            <Label>THE CHRONICLE</Label>
          </Link>
          <a href={BUY_URL} target="_blank" rel="noopener noreferrer" data-menu-item className={ITEM}>
            <Label>BUY $WERGILD</Label>
          </a>
          <div className="mt-1 flex gap-5 md:mt-2">
            <Link href="/me" data-menu-item className={SMALL}>
              <Label>My Shield</Label>
            </Link>
            <Link href="/join" data-menu-item className={SMALL}>
              <Label>The Banners</Label>
            </Link>
          </div>
        </nav>

        <button
          type="button"
          onClick={enter}
          className={`${s.prompt} absolute bottom-[max(18px,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 whitespace-nowrap px-4 py-2 font-display text-[14px] tracking-[0.4em] text-[#f0dcae] [text-shadow:0_1px_4px_rgba(0,0,0,0.95)] md:bottom-[6vh] md:text-[15px]`}
        >
          <span className="md:hidden">TAP TO ENTER</span>
          <span className="hidden md:inline">PRESS ANY KEY</span>
        </button>
      </div>

      {cinematic && (
        <button
          type="button"
          onClick={() => toMap()}
          className="fixed bottom-[max(14px,env(safe-area-inset-bottom))] right-[62px] z-[102] rounded-full border border-gold/40 bg-black/60 px-4 py-1.5 font-book text-[17px] text-parchment/80 hover:border-gold/80 hover:text-parchment max-md:right-[66px] max-md:py-2.5"
        >
          Skip
        </button>
      )}
    </section>
  );
}
