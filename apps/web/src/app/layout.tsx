import type { Metadata } from "next";
import "@fontsource/cinzel/500.css";
import "@fontsource/cinzel/600.css";
import "@fontsource/cinzel/700.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/600.css";
import "@fontsource/jetbrains-mono/700.css";
import "./globals.css";
import { Navbar } from "@/components/Navbar";
import { getMetaStandards } from "@/lib/deepwoken/db";

export const metadata: Metadata = {
  title: "Deepwoken Forge — AI & Custom Build Maker",
  description:
    "Mathematically verified Deepwoken Build Maker combining an AI Strategist with deterministic 330-point Shrine of Order math, Wiki RAG citations, and weekly Discord patch sync.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const meta = getMetaStandards();

  return (
    <html lang="en">
      <body className="antialiased selection:bg-[#c8ab6e]/30 selection:text-[#e6dec8]">
        <Navbar metaVersion={meta.version} lastPatchedAt={meta.lastPatchedAt} />
        <main className="mx-auto max-w-[1440px] px-4 pb-16 pt-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </body>
    </html>
  );
}
