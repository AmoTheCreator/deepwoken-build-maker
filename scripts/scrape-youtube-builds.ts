/**
 * CLI script to run the curated 30-day YouTube Meta-Build Scraper (config/meta-sources.json),
 * validate builds through solver.ts, update data/meta/verified_builds.json & meta_intelligence.json.
 * Supports YouTube Data API v3 (YOUTUBE_API_KEY) with automatic zero-API-key InnerTube fallback.
 */
import "dotenv/config";
import { runYoutube30DayScrape } from "../apps/web/src/lib/meta/youtubeScraper";
import { getMetaIntelligence } from "../apps/web/src/lib/meta/store";

async function main() {
  const maxArg = process.argv.find((a) => a.startsWith("--max-queries="))?.split("=")[1];
  const maxQueries = maxArg ? Number(maxArg) : 8;

  console.log("=== Deepwoken 30-Day YouTube Meta-Build Scraper ===");
  const summary = await runYoutube30DayScrape({ maxQueries });
  console.log(JSON.stringify(summary, null, 2));

  const intel = getMetaIntelligence();
  console.log(
    `\nMeta Intelligence recomputed: ${intel.active30DayBuilds} active 30-day builds (${intel.staleBuilds} archived >30d), ` +
      `${intel.pvpTalentTiers.filter((t) => t.tier === "S-Tier / Core").length} PvP S-Tier talents, ` +
      `${intel.pveTalentTiers.filter((t) => t.tier === "S-Tier / Core").length} PvE S-Tier talents, ` +
      `${intel.statCores.length} mined Pre-Shrine stat cores.`
  );
}

void main();
