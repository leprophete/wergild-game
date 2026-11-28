import type { Metadata } from "next";
import { IM_Fell_English_SC } from "next/font/google";
import PageShell from "@/components/PageShell";
import { Divider } from "@/components/Ornaments";
import Candles from "@/components/chapel/Candles";
import Brazier from "@/components/chapel/Brazier";
import CopyAddress from "@/components/chapel/CopyAddress";
import { fmtDate, fmtSol, fmtTokens, solscanTx } from "@/components/chapel/format";
import { TITHES } from "@/data/tithes";
import { BURNS } from "@/data/burns";
import { CHAPEL } from "@/data/chapel";
import "@/components/chapel/chapel.css";

export const metadata: Metadata = {
  title: "The Tithe — $WERGILD",
  description: "One tenth of every fee to the World Monuments Fund, the rest to the fire. Every Sunday, on-chain.",
};

// the Chapel's titles (this page only)
const fellSC = IM_Fell_English_SC({ subsets: ["latin"], weight: "400", variable: "--nf-fell-sc" });

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export default function TithePage() {
  const given = sum(TITHES.map((t) => t.amountSol));
  const burned = sum(BURNS.map((b) => b.tokensBurned));

  return (
    <PageShell className="chapel-bg">
      <div className={`${fellSC.variable} mx-auto max-w-5xl font-book text-[17px] leading-relaxed text-parchment/85`}>
        <header className="mx-auto max-w-2xl text-center">
          <p className="font-display text-xs tracking-[0.3em] text-gold/60">THE CHAPEL</p>
          <h1 className="chapel-title mt-2 text-[44px] leading-none text-gold sm:text-[56px]">The Tithe</h1>
          <Divider className="mt-5" />
          <div className="space-y-3 text-[19px] italic text-parchment/80">
            <p>For a thousand years, the monks copied what the world was about to forget. The Keeper still does.</p>
            <p>
              One tenth of every fee is his tithe — given to the World Monuments Fund, to keep what is left of the old world
              standing.
            </p>
            <p>The rest is given to the fire. Every Sunday, the Keeper buys back the war and burns it.</p>
          </div>
        </header>

        {/* in plain words */}
        <section aria-labelledby="plain" className="chapel-altar mx-auto mt-10 max-w-3xl rounded-sm px-5 py-6 sm:px-8">
          <h2 id="plain" className="chapel-title text-[24px] text-gold">
            In plain words
          </h2>
          <p className="mt-2 text-[19px] font-semibold text-parchment">
            10% of creator fees → World Monuments Fund. 90% → bought back and burned. Every Sunday. All on-chain.
          </p>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-parchment/80 marker:text-gold/60">
            <li>Every trade of $WERGILD pays a small creator fee. Those fees are split between two public wallets.</li>
            <li>
              <b className="text-parchment">The Tithe wallet</b> receives 10%. Every Sunday, it is donated to the World
              Monuments Fund through Donate.gg.
            </li>
            <li>
              <b className="text-parchment">The Fire wallet</b> receives 90%. Every Sunday, it buys back $WERGILD and burns
              it: those tokens are gone for good.
            </li>
            <li>Every donation and every burn is a Solana transaction anyone can check, linked below.</li>
          </ul>

          <div className="mt-5">
            <CopyAddress
              label="The Tithe wallet"
              share="10%"
              note="Donated every Sunday to the World Monuments Fund, via Donate.gg."
              address={CHAPEL.titheWallet}
            />
            <CopyAddress
              label="The Fire wallet"
              share="90%"
              note="Every Sunday, buys back $WERGILD and burns it."
              address={CHAPEL.fireWallet}
            />
          </div>
        </section>

        {/* the two altars */}
        <div className="mt-10 grid gap-6 md:grid-cols-2">
          <section aria-labelledby="candles" className="chapel-altar flex flex-col rounded-sm px-5 py-6 sm:px-7">
            <h2 id="candles" className="chapel-title text-center text-[28px] text-gold">
              The Candles
            </h2>
            <p className="mt-1 text-center text-[18px] text-parchment/80">
              <span className="font-semibold tabular-nums text-parchment">{fmtSol(given)} SOL</span> given to the World
              Monuments Fund
            </p>
            <div className="mt-6">
              <Candles tithes={TITHES} />
            </div>
            <p className="mt-5 text-center text-[16px] italic text-parchment/50">One candle for each Sunday&apos;s gift.</p>
          </section>

          <section aria-labelledby="brazier" className="chapel-altar flex flex-col rounded-sm px-5 py-6 sm:px-7">
            <h2 id="brazier" className="chapel-title text-center text-[28px] text-gold">
              The Brazier
            </h2>
            <p className="mt-1 text-center text-[18px] text-parchment/80">
              <span className="font-semibold tabular-nums text-parchment">{fmtTokens(burned)} $WERGILD</span> returned to
              the fire
            </p>
            {/* before the first burn, the fire and its notice sit in the middle of the altar */}
            <div className={BURNS.length === 0 ? "flex flex-1 flex-col justify-center pb-6" : "mt-4"}>
              <Brazier burns={BURNS} />
              {BURNS.length === 0 && (
                <p className="mt-5 text-center text-[17px] italic text-parchment/60">The fire has not yet been fed.</p>
              )}
            </div>
            {BURNS.length === 0 ? null : (
              <ul className="mt-4 text-[17px]">
                {BURNS.map((b) => (
                  <li key={b.txSignature} className="border-t border-gold/15 py-2.5 first:border-t-0">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-semibold tabular-nums text-parchment">{fmtTokens(b.tokensBurned)} $WERGILD</span>
                      <a
                        href={solscanTx(b.txSignature)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 text-gold/90 underline decoration-gold/40 underline-offset-4 hover:text-gold"
                      >
                        View transaction
                      </a>
                    </div>
                    <div className="text-[16px] text-parchment/60">
                      <span className="italic">{fmtDate(b.date)}</span> · <span className="tabular-nums">{fmtSol(b.solUsed)} SOL used</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </PageShell>
  );
}
