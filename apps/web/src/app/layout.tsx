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
import { BuilderSessionProvider } from "@/components/BuilderSessionContext";
import { Navbar } from "@/components/Navbar";
import { getGameDb, getMetaStandards } from "@/lib/deepwoken/db";
import { getMetaIntelligence } from "@/lib/meta/store";

export const metadata: Metadata = {
  title: "Deepwoken Builder — Manual Sheet, Shrine Solver & Meta AI",
  description:
    "Authentic deepwoken.co/builder-inspired build maker with deterministic 330-point Shrine of Order math, 30-day YouTube & Discord Meta-RAG AI, and QLoRA training export.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const db = getGameDb();
  const meta = getMetaStandards();
  const intel = getMetaIntelligence();

  return (
    <html lang="en">
      <body className="antialiased selection:bg-[#9e9376]/30 selection:text-[#e8e1cf]">
        <BuilderSessionProvider db={db}>
          <Navbar metaVersion={meta.version} active30DayBuilds={intel.active30DayBuilds} />
          <main className="mx-auto max-w-[1600px] px-3 pb-10 pt-3">
            {children}
          </main>
        </BuilderSessionProvider>
      </body>
    </html>
  );
}
