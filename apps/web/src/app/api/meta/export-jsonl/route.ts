import { NextRequest, NextResponse } from "next/server";
import { getGameDb } from "@/lib/deepwoken/db";
import { getVerifiedBuilds } from "@/lib/meta/store";
import { buildTrainingJsonlDataset } from "@/lib/meta/trainingExport";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const split = req.nextUrl.searchParams.get("split") === "val" ? "val" : "train";
  const format = req.nextUrl.searchParams.get("format") || "jsonl";

  const builds = getVerifiedBuilds();
  const db = getGameDb();
  const dataset = buildTrainingJsonlDataset(builds, db, { includeStale: false, valRatio: 0.2 });

  if (format === "meta") {
    return NextResponse.json({
      trainCount: dataset.trainRecords.length,
      valCount: dataset.valRecords.length,
      skippedCount: dataset.skippedCount,
      samplePrompt: dataset.trainRecords[0]?.messages[1]?.content ?? "",
    });
  }

  const content = split === "val" ? dataset.valJsonl : dataset.trainJsonl;
  const filename = split === "val" ? "deepwoken_meta_val.jsonl" : "deepwoken_meta_train.jsonl";

  return new NextResponse(content + (content ? "\n" : ""), {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
