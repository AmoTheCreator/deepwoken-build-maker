import { NextResponse } from "next/server";
import {
  getMetaIntelligence,
  getMetaSourcesConfig,
  getVerifiedBuilds,
} from "@/lib/meta/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const verifiedBuilds = getVerifiedBuilds();
  const intelligence = getMetaIntelligence();
  const sourcesConfig = getMetaSourcesConfig();

  return NextResponse.json({
    verifiedBuilds,
    intelligence,
    sourcesConfig,
  });
}
