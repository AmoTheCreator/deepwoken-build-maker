import { NextRequest, NextResponse } from "next/server";
import { extractDeepwokenBuildIds } from "@deepwoken/shared";
import { getVerifiedBuilds, ingestCandidateBuilds } from "@/lib/meta/store";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      rawText?: string;
      sourceLabel?: string;
      source?: "community_paste" | "discord_inbox" | "discord_feed" | "reddit" | "youtube";
    };

    const rawText = typeof body.rawText === "string" ? body.rawText : "";
    if (!rawText.trim()) {
      return NextResponse.json(
        { error: "Paste Discord chat logs, deepwoken.co/builder?id=... links, or DiscordChatExporter JSON." },
        { status: 400 }
      );
    }

    const sourceLabel = body.sourceLabel?.trim() || "Discord Community Dump";
    const source = body.source || "community_paste";
    const extracted = extractDeepwokenBuildIds(rawText, sourceLabel);

    if (extracted.length === 0) {
      return NextResponse.json({
        ok: true,
        extractedCount: 0,
        added: 0,
        duplicates: 0,
        rejected: 0,
        message: "No deepwoken.co/builder?id=... links were found in the pasted text.",
        verifiedBuilds: getVerifiedBuilds(),
      });
    }

    const result = await ingestCandidateBuilds(
      extracted.map((item) => ({
        buildId: item.buildId,
        source,
        creatorOrServer: item.authorOrServer,
        publishedAt: item.publishedAt || new Date().toISOString(),
        trustWeight: source === "reddit" ? 0.7 : 1.5,
        category: item.category,
        tags: item.tags,
        notes: item.contextSnippet,
      }))
    );

    return NextResponse.json({
      ok: true,
      extractedCount: extracted.length,
      ...result,
      verifiedBuilds: getVerifiedBuilds(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Bulk import failed" },
      { status: 500 }
    );
  }
}
