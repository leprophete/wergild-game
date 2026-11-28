import Link from "next/link";

/** One line at the foot of every page (root layout): where the creator fees go. */
export default function ChapelFooter() {
  return (
    <footer className="border-t border-gold/10 bg-charcoal px-16 py-5 text-center font-book text-[15px] italic text-parchment/55">
      One tenth to the World Monuments Fund, the rest to the fire —{" "}
      <Link href="/tithe" className="not-italic text-gold/80 underline decoration-gold/30 underline-offset-4 hover:text-gold">
        visit the Chapel
      </Link>
    </footer>
  );
}
