"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Changing section turns the page (400 ms): the browser snapshots the old page (View Transitions
 * API, GPU-composited) and the leaf swings away from the left edge over the new one.
 * With prefers-reduced-motion, a plain cross-fade. Browsers without the API just navigate.
 * Links opt out with `data-no-turn`.
 *
 * The new page may be slow to come (first visit: its code and data are not loaded yet). The browser
 * freezes the screen while it waits, so the wait is capped at READY_WAIT: past that, the leaf turns
 * onto a blank waiting page ("Turning the page…") that the real page replaces as soon as it is
 * there. Without it, the leaf turned back onto the old page and the visitor clicked a second time.
 */
const READY_WAIT = 450;
let done: (() => void) | null = null;
let pending = false;

/** The blank page the leaf turns onto when the next page is not there yet. */
function showWaitingPage() {
  if (document.getElementById("turn-wait")) return;
  const el = document.createElement("div");
  el.id = "turn-wait";
  el.setAttribute("role", "status");
  el.textContent = "Turning the page…";
  document.body.appendChild(el);
}
function hideWaitingPage() {
  const el = document.getElementById("turn-wait");
  if (!el) return;
  el.classList.add("is-gone");
  setTimeout(() => el.remove(), 300);
}

export default function PageTurn() {
  const router = useRouter();
  const path = usePathname();

  // the new page is committed: the browser may snapshot it and play the turn
  useEffect(() => {
    done?.();
    done = null;
    pending = false;
    hideWaitingPage();
  }, [path]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!(a instanceof HTMLAnchorElement)) return;
      if ((a.target && a.target !== "_self") || a.hasAttribute("download") || a.hasAttribute("data-no-turn")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname) return;
      const d = document.documentElement;
      if (!document.startViewTransition) return;

      // take the navigation from next/link, inside a view transition
      e.preventDefault();
      if (pending) return; // a page is already on its way: a second click must not turn again
      pending = true;
      d.dataset.turn = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "fade" : "leaf";
      const t = document.startViewTransition(
        () =>
          new Promise<void>((resolve) => {
            done = resolve;
            // a slow page: turn onto the waiting page rather than freeze (or turn back to this one)
            setTimeout(() => {
              if (done !== resolve) return;
              showWaitingPage();
              resolve();
            }, READY_WAIT);
            router.push(url.pathname + url.search + url.hash);
          }),
      );
      t.finished.finally(() => delete d.dataset.turn);
      // never stuck: if the page somehow never comes, give the old one back after 15 s
      setTimeout(() => {
        if (!pending) return;
        pending = false;
        hideWaitingPage();
      }, 15_000);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [router]);

  return null;
}
