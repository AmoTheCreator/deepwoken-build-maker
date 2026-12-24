import "dotenv/config";
import { PatchDebounceBuffer } from "./buffer";
import { parsePatchLog } from "./parser";
import { syncApprovedPatch } from "./syncClient";

const SAMPLE_SPLIT_ANNOUNCEMENTS = [
  {
    id: "sim-msg-1",
    channelId: "sim-patch-feed",
    authorId: "official-deepwoken-webhook",
    authorBot: true,
    webhookId: "wh-deepwoken-update-log",
    createdTimestamp: Date.now() - 2000,
    content: [
      "**Deepwoken Weekly Balance Patch v2026.12.W5**",
      "⏫ Crypt Blade base damage increased from 25 to 26.5 for improved Shadowcast Heavy parity.",
      "⚖️ Showstopper requirement changed from 40 Strength to 35 Strength to reward hybrid skirmishers.",
    ].join("\n"),
  },
  {
    id: "sim-msg-2",
    channelId: "sim-patch-feed",
    authorId: "official-deepwoken-webhook",
    authorBot: true,
    webhookId: "wh-deepwoken-update-log",
    createdTimestamp: Date.now() - 1000,
    content: [
      "⏫ Gran Sudaruska critical frostburst radius slightly expanded in Layer 2 & Diluvian waves.",
      "⏬ Reinforced Armor penalty on post-shrine Fortitude drop made slightly stricter below 90 FTD.",
      "💡 New Bloodrend synergy notes added for crimson posture pressure.",
      "🩹 Fixed visual trail glitch on Glacial Arc.",
    ].join("\n"),
  },
];

async function runSimulation() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const modeArg = args.find((a) => a.startsWith("--mode="))?.split("=")[1];
  const mode: "all" | "meta_only" = modeArg === "meta_only" ? "meta_only" : "all";
  const webApiUrl = process.env.WEB_API_URL || "http://localhost:3000";

  console.log("=== Deepwoken Patch Bot Local Simulator ===");
  console.log(`Target Website: ${webApiUrl} | Sync Mode: ${mode} | Dry Run: ${dryRun}`);

  const buffer = new PatchDebounceBuffer({
    patchFeedChannelId: "sim-patch-feed",
    botUserId: "our-bot-id",
    debounceMs: 50,
    onFlush: async (batch) => {
      console.log(`\n[1/3] Debounce Buffer combined ${batch.messageIds.length} webhook messages:`);
      console.log(batch.combinedLog);

      console.log("\n[2/3] Parsing emoji-coded patch notes...");
      const proposal = await parsePatchLog(batch.combinedLog, "simulation");
      console.log(`  Version: ${proposal.version}`);
      console.log(`  DB Patches (${proposal.dbPatches.length}):`);
      for (const op of proposal.dbPatches) {
        console.log(`    - ${op.entityName} (${op.entityType}.${op.field}): ${JSON.stringify(op.newValue)} [conf=${op.confidence}]`);
      }
      console.log(`  Meta Updates (${proposal.metaUpdates.length}):`);
      for (const mu of proposal.metaUpdates) {
        console.log(`    - [${mu.category}/${mu.impact}] ${mu.title}`);
      }
      if (proposal.ambiguousWarnings.length > 0) {
        console.log(`  Ambiguous Warnings: ${proposal.ambiguousWarnings.join(" | ")}`);
      }

      if (dryRun) {
        console.log("\n[3/3] Dry run enabled — skipped HTTP POST to /api/admin/apply-patch.");
        return;
      }

      console.log(`\n[3/3] Signing with HMAC-SHA256 and syncing to ${webApiUrl}/api/admin/apply-patch...`);
      const result = await syncApprovedPatch({
        proposal,
        mode,
        approvedBy: "LocalSimulatorCLI",
        webApiUrl,
      });

      if (result.ok) {
        console.log("  ✓ Patch successfully synced to website!", JSON.stringify(result.data, null, 2));
      } else {
        console.error(`  ✕ Failed to sync patch (HTTP ${result.status}):`, result.error);
        process.exitCode = 1;
      }
    },
  });

  for (const msg of SAMPLE_SPLIT_ANNOUNCEMENTS) {
    buffer.ingest(msg);
  }

  // Wait for debounce window flush
  await new Promise((r) => setTimeout(r, 150));
}

void runSimulation();
