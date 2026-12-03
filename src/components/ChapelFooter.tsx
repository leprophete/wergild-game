"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";

/** The secondary pages, also in the header menu (SiteNav). */
const FOOTER_NAV = [
  ["/join", "The Banners"],
  ["/ranking", "The Ranking"],
  ["/archive", "The Archive"],
  ["/tithe", "The Tithe"],
] as const;

/** The foot of every page but the title screen (root layout): the secondary pages, and where the creator fees go. */
export default function ChapelFooter() {
  if (usePathname() === "/") return null; // the home page is the title screen alone
  return (
    <footer className="border-t border-gold/10 bg-charcoal px-16 py-5 text-center font-book text-[15px] italic text-parchment/55">
      <nav aria-label="More" className="mb-3 flex flex-wrap justify-center gap-x-6 gap-y-1 not-italic text-sm text-parchment/70">
        {FOOTER_NAV.map(([href, label]) => (
          <Link key={href} href={href} className="hover:text-parchment">
            {label}
          </Link>
        ))}
      </nav>
      One tenth to the ruined chapel of Sachas, the rest to the fire —{" "}
      <Link href="/tithe" className="not-italic text-gold/80 underline decoration-gold/30 underline-offset-4 hover:text-gold">
        visit the Chapel
      </Link>
    </footer>
  );
}
