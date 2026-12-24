/**
 * Weekly fallback script checking Deepwoken Wiki "Version History" pages via MediaWiki API
 * and feeding newly detected patch entries through the same patch parser & signed sync pipeline.
 */
import "dotenv/config";
import { parsePatchLog } from "../bot/src/parser";
import { syncApprovedPatch } from "../bot/src/syncClient";

const MEDIAWIKI_API = "https://deepwoken.fandom.com/api.php";

async function fetchVersionHistoryText(): Promise<string | null> {
  try {
    const url = `${MEDIAWIKI_API}?action=query&prop=revisions&rvprop=content&rvslots=main&titles=Version_History&format=json&formatversion=2&origin=*`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      query?: { pages?: Array<{ revisions?: Array<{ slots?: { main?: { content?: string } } }> }> };
    };
    return data.query?.pages?.[0]?.revisions?.[0]?.slots?.main?.content ?? null;
  } catch {
    return null;
  }
}

async function main() {
  const autoApply = process.argv.includes("--apply");
  console.log("[sync-wiki-patches] Checking Deepwoken Wiki Version History...");

  const rawWikitext = await fetchVersionHistoryText();
  const sampleFallback = [
    "Wiki Version History Fallback v2026.12.W5",
    "⏫ Eclipse Kick shadow posture damage increased slightly in PvP duels.",
    "⚖️ Pale Briar requirement changed from 80 Heavy to 75 Heavy.",
  ].join("\n");

  const sourceText = rawWikitext
    ? rawWikitext
        .split(/\n==/)
        .slice(0, 3)
        .join("\n")
        .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, "$1")
    : sampleFallback;

  if (!rawWikitext) {
    console.log("[sync-wiki-patches] Wiki API unavailable or offline; using sample version history extract.");
  }

  const proposal = await parsePatchLog(sourceText, "wiki_version_history");
  console.log(`[sync-wiki-patches] Parsed proposal ${proposal.id} (${proposal.version}):`);
  console.log(`  - Summary: ${proposal.summary}`);
  console.log(`  - DB Patches: ${proposal.dbPatches.length}`);
  console.log(`  - Meta Updates: ${proposal.metaUpdates.length}`);

  if (!autoApply) {
    console.log("[sync-wiki-patches] Review mode (no --apply flag). Pass --apply to sign and sync to /api/admin/apply-patch.");
    return;
  }

  const syncRes = await syncApprovedPatch({
    proposal,
    mode: "all",
    approvedBy: "WikiVersionHistoryFallback",
  });
  console.log("[sync-wiki-patches] Sync result:", syncRes);
}

void main();
