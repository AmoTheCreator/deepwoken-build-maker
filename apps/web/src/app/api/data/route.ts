import { NextResponse } from "next/server";
import { getAiConfig } from "@/lib/ai/provider";
import { getGameDb, getMetaStandards, getPatchHistory } from "@/lib/deepwoken/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = getGameDb();
  const meta = getMetaStandards();
  const history = getPatchHistory();
  const ai = getAiConfig();

  return NextResponse.json({
    db,
    meta,
    history,
    aiMode: {
      provider: ai.provider,
      model: ai.model,
      isMock: ai.isMock,
    },
  });
}
