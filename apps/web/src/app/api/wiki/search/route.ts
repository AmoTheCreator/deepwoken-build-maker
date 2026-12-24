import { NextRequest, NextResponse } from "next/server";
import { searchWiki } from "@/lib/wiki";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q") ?? "";
  const limit = Math.min(12, Math.max(1, Number(req.nextUrl.searchParams.get("limit") ?? 6)));
  if (!q.trim()) {
    return NextResponse.json({ results: [] });
  }
  const results = await searchWiki(q, { limit, allowLiveFallback: true });
  return NextResponse.json({ query: q, results });
}
