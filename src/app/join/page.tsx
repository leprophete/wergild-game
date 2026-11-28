import type { Metadata } from "next";
import { IM_Fell_English_SC } from "next/font/google";
import PageShell from "@/components/PageShell";
import JoinClient from "./JoinClient";

export const metadata: Metadata = {
  title: "Choose your Banner — $WERGILD",
  description: "Five Banners hang in the hall. Swear your oath to one of them.",
};

// the plates' titles (this page only)
const fellSC = IM_Fell_English_SC({ subsets: ["latin"], weight: "400", variable: "--nf-fell-sc" });

export default function JoinPage() {
  return (
    <PageShell>
      <div className={fellSC.variable}>
        <JoinClient />
      </div>
    </PageShell>
  );
}
