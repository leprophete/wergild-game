"use client";

import { Fragment, useEffect, useRef, useState } from "react";

export interface ScrollEntry {
  hour: number;
  /** "Hora XVII · Day III" */
  stamp: string;
  text: string;
  banner: { name: string; color: string } | null;
}

/** one letter every 25 ms, as if traced with the quill */
const QUILL_MS = 25;
/** the tracing waits for the page to have scrolled down to it */
const QUILL_START_MS = 700;
const SEEN_KEY = "wergild:chronicle:traced";

/** The Banner's little escutcheon, in the entry's left margin. */
function Escutcheon({ banner }: { banner: NonNullable<ScrollEntry["banner"]> }) {
  return (
    <svg viewBox="0 0 20 24" className="chron-escutcheon" role="img" aria-label={banner.name}>
      <title>{banner.name}</title>
      <path d="M2 2h16v9c0 6-4 9.5-8 11-4-1.5-8-5-8-11z" fill={banner.color} stroke="#6b4a1c" strokeWidth="1.2" />
      <path d="M4 4h12" stroke="#B8892B" strokeWidth="1" opacity=".8" />
    </svg>
  );
}

/** A small gold ornament between two entries. */
function Separator() {
  return (
    <li aria-hidden className="chron-sep">
      <svg viewBox="0 0 80 10" width="80" height="10">
        <path d="M2 5h28M50 5h28" stroke="#B8892B" strokeWidth=".8" opacity=".7" />
        <path d="M40 1l4 4-4 4-4-4z" fill="#B8892B" />
        <circle cx="33" cy="5" r="1.1" fill="#B8892B" />
        <circle cx="47" cy="5" r="1.1" fill="#B8892B" />
      </svg>
    </li>
  );
}

/** The line: a gilded drop cap, then the text (traced letter by letter for the newest entry). */
function Line({ text, quill }: { text: string; quill: boolean }) {
  const [cap, ...rest] = Array.from(text);
  if (!quill)
    return (
      <p className="chron-text">
        <span className="chron-cap">{cap}</span>
        {rest.join("")}
      </p>
    );
  return (
    <p className="chron-text">
      <span className="sr-only">{text}</span>
      <span aria-hidden className="chron-quill">
        <span className="chron-cap" style={{ animationDelay: `${QUILL_START_MS}ms` }}>
          {cap}
        </span>
        {rest.map((ch, i) => (
          <span key={i} style={{ animationDelay: `${QUILL_START_MS + (i + 1) * QUILL_MS}ms` }}>
            {ch}
          </span>
        ))}
      </span>
    </p>
  );
}

function Entries({ list, quillLast, lastRef }: { list: ScrollEntry[]; quillLast: boolean; lastRef?: React.Ref<HTMLLIElement> }) {
  return (
    <ol className="chron-entries">
      {list.map((e, i) => {
        const last = i === list.length - 1;
        return (
          <Fragment key={e.hour}>
            {i > 0 && <Separator />}
            <li ref={last ? lastRef : undefined} id={i === 0 ? "first-knell" : undefined} className="chron-entry">
              {e.banner && <Escutcheon banner={e.banner} />}
              <div className="chron-stamp">{e.stamp}</div>
              <Line text={e.text} quill={last && quillLast} />
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}

/**
 * The Monk's roll, in three pieces: the top of the scroll, a middle that repeats downwards and
 * grows with the entries, and the rolled bottom. The edges of the pictures fade out, so the pieces
 * overlap by a share of the width (margins in % follow the width at every screen size).
 * Opening the page scrolls down to the newest entry, which is traced with the quill once.
 */
export default function ChronicleScroll({ entries, demo, notice }: { entries: ScrollEntry[]; demo: ScrollEntry[]; notice: string | null }) {
  const lastRef = useRef<HTMLLIElement>(null);
  const shown = entries.length ? entries : demo;
  const newest = shown.at(-1)?.hour ?? null;
  // traced once: a newest entry already traced in this browser is written at once
  const [traced, setTraced] = useState(false);

  useEffect(() => {
    if (newest === null) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    lastRef.current?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    try {
      if (localStorage.getItem(SEEN_KEY) === String(newest)) setTraced(true);
      else localStorage.setItem(SEEN_KEY, String(newest));
    } catch {
      /* private mode: trace it */
    }
  }, [newest]);

  return (
    <div className="chron-layout">
      <div className="chron-roll">
        {/* eslint-disable-next-line @next/next/no-img-element -- fixed-ratio pieces of one picture */}
        <img src="/chronicle/scroll-top.webp" alt="" width={1000} height={224} className="chron-roll-top" />
        <div className="chron-roll-middle">
          {/* the title, written on the top of the roll (pulled up into its parchment) */}
          <header className="chron-head">
            <h1 className="chron-title">The Chronicle</h1>
            <p className="chron-subtitle">At every knell, one line. Nothing is written that did not happen.</p>
          </header>
          {shown.length > 1 && (
            <a href="#first-knell" className="chron-first">
              Read from the first knell ↑
            </a>
          )}
          {notice && <p className="chron-notice">{notice}</p>}
          {entries.length > 0 && <Entries list={entries} quillLast={!traced} lastRef={lastRef} />}
          {entries.length === 0 && demo.length > 0 && (
            <section aria-labelledby="demo-season">
              <h2 id="demo-season" className="chron-demo-title">
                Demo season
              </h2>
              <Entries list={demo} quillLast={!traced} lastRef={lastRef} />
            </section>
          )}
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- fixed-ratio pieces of one picture */}
        <img src="/chronicle/scroll-bottom.webp" alt="" width={1000} height={368} className="chron-roll-bottom" />
        {/* the Monk will stand here: right of the roll by its newest entry on desktop, above it on mobile */}
        <aside aria-hidden className="chron-monk" data-slot="monk" />
      </div>
    </div>
  );
}
