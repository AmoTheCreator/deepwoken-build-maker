import { NextRequest, NextResponse } from "next/server";
import { extractDeepwokenBuildIds, solveBuild } from "@deepwoken/shared";
import { getGameDb } from "@/lib/deepwoken/db";
import { fetchDeepwokenCoBuildById } from "@/lib/meta/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const rawParam = req.nextUrl.searchParams.get("id") || req.nextUrl.searchParams.get("url") || "";
  const trimmed = rawParam.trim();
  if (!trimmed) {
    return NextResponse.json({ error: "Missing deepwoken.co build ID or URL." }, { status: 400 });
  }

  // Extract ID from full URL or accept bare alphanumeric ID
  const extracted = extractDeepwokenBuildIds(trimmed);
  const buildId = extracted[0]?.buildId || (/^[A-Za-z0-9_-]{3,40}$/.test(trimmed) ? trimmed : "");
  if (!buildId) {
    return NextResponse.json(
      { error: "Could not extract a valid deepwoken.co/builder?id=... identifier." },
      { status: 400 }
    );
  }

  const db = getGameDb();
  const fetched = await fetchDeepwokenCoBuildById(buildId, "PvP", db);
  if (!fetched) {
    return NextResponse.json(
      {
        error: `Could not fetch build "${buildId}" from api.deepwoken.co (offline or unknown ID). Try a verified build ID from /meta (e.g., sgDiluv26A or ladiShadMed1).`,
      },
      { status: 404 }
    );
  }

  const solver = solveBuild(fetched.build, db);
  return NextResponse.json({
    ok: true,
    buildId,
    origin: fetched.origin,
    build: fetched.build,
    solver,
  });
}
