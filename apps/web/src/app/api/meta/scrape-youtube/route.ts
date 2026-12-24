import { NextRequest, NextResponse } from "next/server";
import { getMetaIntelligence, getVerifiedBuilds } from "@/lib/meta/store";
import { runYoutube30DayScrape } from "@/lib/meta/youtubeScraper";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const maxQueries = typeof body.maxQueries === "number" ? Math.min(13, Math.max(1, body.maxQueries)) : 5;
    const summary = await runYoutube30DayScrape({ maxQueries });
    const intelligence = getMetaIntelligence();
    const verifiedBuilds = getVerifiedBuilds();

    return NextResponse.json({
      ok: true,
      summary,
      intelligence,
      verifiedBuilds,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "YouTube scrape failed" },
      { status: 500 }
    );
  }
}
