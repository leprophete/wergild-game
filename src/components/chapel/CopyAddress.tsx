"use client";

import { useState } from "react";
import { solscanAccount } from "./format";

/** A public wallet: the address, a copy button and a Solscan link; before launch, a plain notice. */
export default function CopyAddress({ label, share, note, address }: { label: string; share: string; note: string; address: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard refused: the address stays selectable */
    }
  };

  return (
    <div className="border-t border-gold/15 py-4 first:border-t-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="chapel-title text-[21px] text-gold">
          {label} <span className="font-book text-[17px] text-parchment/60">· {share}</span>
        </h3>
      </div>
      <p className="mt-0.5 text-[17px] text-parchment/70">{note}</p>
      {address ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
          <code className="break-all rounded-sm bg-black/30 px-2 py-1 font-book text-[16px] tabular-nums text-parchment/90">{address}</code>
          <button
            type="button"
            onClick={copy}
            className="rounded-sm border border-gold/40 px-2.5 py-1 text-[15px] text-gold hover:border-gold/80 hover:bg-gold/10"
          >
            {copied ? "Copied" : "Copy"}
          </button>
          <a
            href={solscanAccount(address)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[15px] text-gold/90 underline decoration-gold/40 underline-offset-4 hover:text-gold"
          >
            View on Solscan
          </a>
        </div>
      ) : (
        <p className="mt-2 text-[17px] italic text-parchment/50">Address revealed at launch</p>
      )}
    </div>
  );
}
