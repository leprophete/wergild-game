import type { Metadata, Viewport } from "next";
import { Cinzel, EB_Garamond } from "next/font/google";
import "./globals.css";
import Providers from "@/components/wallet/Providers";
import { IlluminationDefs } from "@/components/IlluminatedInitial";
import PageTurn from "@/components/book/PageTurn";
import SoundToggle from "@/components/SoundToggle";
import ChapelFooter from "@/components/ChapelFooter";


const cinzel = Cinzel({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--nf-cinzel" });
// the variable font (no weight list): Google serves it from plain URLs (static instances come as "l/font?kit=" URLs, which Turbopack cannot load)
const book = EB_Garamond({ subsets: ["latin"], style: ["normal", "italic"], variable: "--nf-book" });

export const metadata: Metadata = {
  title: "$WERGILD",
  description: "Every token has a price in blood.",
};

export const viewport: Viewport = {
  themeColor: "#141210",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${cinzel.variable} ${book.variable}`}>
      <body className="bg-charcoal font-book text-parchment antialiased">
        <IlluminationDefs />
        <Providers>{children}</Providers>
        <ChapelFooter />
        <PageTurn />
        <SoundToggle />
      </body>
    </html>
  );
}
