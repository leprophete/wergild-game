import type { Metadata } from "next";
import Link from "next/link";
import { CHRONICLE_PAGE_LINES } from "@config/game";
import PageShell from "@/components/PageShell";
import { Divider } from "@/components/Ornaments";
import { IlluminatedInitial } from "@/components/IlluminatedInitial";
import { getServerReadSupabase } from "@/lib/supabase/client";
import { loadMonkEntries } from "@/lib/game/monkServer";
import { monkLine } from "@/lib/game/monk";

export const metadata: Metadata = {
  title: "The Monk's Chronicle — $WERGILD",
  description: "One line for every knell of the war, written by the Monk from what truly happened that hour.",
};
export const revalidate = 60;

const dateOf = (hour: number) => {
  const d = new Date(hour + 3_600_000);
  return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })} · ${d.toISOString().slice(11, 16)} UTC`;
};

/** /chronicle — the Monk's last 20 lines on an illuminated parchment leaf (newest first). */
export default async function ChroniclePage() {
  const sb = getServerReadSupabase();
  let lines: { hour: number; text: string }[] = [];
  let failed = false;
  try {
    lines = sb ? (await loadMonkEntries(sb, CHRONICLE_PAGE_LINES)).map((e) => ({ hour: e.hour, text: monkLine(e.facts) })) : [];
  } catch (e) {
    console.error("chronicle page: read failed", e);
    failed = true;
  }

  return (
    <PageShell>
      <div className="mx-auto max-w-3xl">
        <header className="text-center">
          <h1 className="font-display text-2xl tracking-[0.2em] text-gold">THE MONK&apos;S CHRONICLE</h1>
          <p className="mt-1 font-book text-lg italic text-parchment/70">At every knell, one line. Nothing is written that did not happen.</p>
        </header>

        <article className="relative mt-8 border-[3px] border-double border-gold/70 bg-[#E6D8B8] px-6 py-8 text-[#2A1F14] shadow-[0_14px_36px_rgba(0,0,0,0.6),inset_0_0_60px_rgba(120,85,40,0.35)] sm:px-12 sm:py-10">
          <div aria-hidden className="pointer-events-none absolute inset-2 border border-[#8a6b3a]/40" />
          {failed ? (
            <p className="text-center font-book text-lg italic text-[#2A1F14]/70">The scriptorium is closed. Come back in a moment.</p>
          ) : lines.length === 0 ? (
            <p className="text-center font-book text-lg italic text-[#2A1F14]/70">
              The Monk has trimmed his quill, but no knell has rung yet. The first line will be written at the first scored hour.
            </p>
          ) : (
            <ol className="space-y-5">
              {lines.map((l, i) => (
                <li key={l.hour} className="flow-root">
                  <div className="font-display text-[11px] tracking-[0.18em] text-[#8E1B1B]">{dateOf(l.hour).toUpperCase()}</div>
                  <p className="mt-1 font-book text-[18px] leading-relaxed">
                    {i === 0 ? (
                      <>
                        <IlluminatedInitial letter={l.text.charAt(0)} className="float-left mr-2 mt-1 h-[3.4em] w-[3.4em] drop-shadow-[0_2px_4px_rgba(0,0,0,0.35)]" />
                        {l.text.slice(1)}
                      </>
                    ) : (
                      <>
                        <span className="font-display text-[1.25em] text-[#8E1B1B]">{l.text.charAt(0)}</span>
                        {l.text.slice(1)}
                      </>
                    )}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </article>

        <Divider className="mt-10" />
        <p className="text-center font-book text-[15px] italic text-parchment/60">
          Wallets are cut short (7xQ…f2). The older seasons rest in{" "}
          <Link href="/archive" className="text-gold underline decoration-gold/40 underline-offset-4 hover:text-parchment">
            the Chronicles
          </Link>
          .
        </p>
      </div>
    </PageShell>
  );
}
