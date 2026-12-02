import type { Metadata } from "next";
import HomeClient from "./HomeClient";

export const metadata: Metadata = {
  title: "$WERGILD — Every token has a price in blood",
  description:
    "A war of five Banners on an old parchment map. Hold $WERGILD to raise soldiers, swear to a Banner, conquer the map. Seasons of 14 days.",
};

export default function Home() {
  return (
    // no site header here: the title screen's own menu leads everywhere
    <div className="min-h-dvh overflow-x-clip bg-charcoal text-parchment">
      <HomeClient />
    </div>
  );
}
