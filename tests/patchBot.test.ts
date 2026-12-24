import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  PATCH_SIGNATURE_HEADER,
  PATCH_TIMESTAMP_HEADER,
  signPatchPayload,
} from "@deepwoken/shared/hmac";
import { FlushedPatchBatch, PatchDebounceBuffer } from "../bot/src/buffer";
import { parsePatchLogDeterministic } from "../bot/src/parser";
import { POST as applyPatchRoute } from "../apps/web/src/app/api/admin/apply-patch/route";
import {
  getGameDb,
  getMetaStandards,
  getPatchHistory,
  resetRuntimeStoresToSeed,
} from "../apps/web/src/lib/deepwoken/db";

const TEST_SECRET = "deepwoken-test-hmac-secret";

describe("Discord Patch Bot & HMAC Sync API", () => {
  afterEach(() => {
    resetRuntimeStoresToSeed();
    delete process.env.ADMIN_SYNC_SECRET;
  });

  it("buffers split webhook messages from #patch-feed chronologically while accepting webhookId posts and ignoring own/other-channel messages", async () => {
    const flushed: FlushedPatchBatch[] = [];
    const buffer = new PatchDebounceBuffer({
      patchFeedChannelId: "chan-patch-feed",
      botUserId: "bot-self-id",
      debounceMs: 40,
      onFlush: (batch) => {
        flushed.push(batch);
      },
    });

    // Should IGNORE: wrong channel
    expect(
      buffer.ingest({
        id: "m-wrong-chan",
        channelId: "chan-general",
        content: "⏫ Ignored message",
        createdTimestamp: 1000,
        authorId: "wh-1",
        authorBot: true,
        webhookId: "wh-1",
      })
    ).toBe(false);

    // Should IGNORE: bot's own message
    expect(
      buffer.ingest({
        id: "m-self",
        channelId: "chan-patch-feed",
        content: "⏫ Own bot echo",
        createdTimestamp: 1005,
        authorId: "bot-self-id",
        authorBot: true,
        webhookId: null,
      })
    ).toBe(false);

    // Should IGNORE: random non-webhook bot
    expect(
      buffer.ingest({
        id: "m-other-bot",
        channelId: "chan-patch-feed",
        content: "⏫ Random bot",
        createdTimestamp: 1006,
        authorId: "other-bot",
        authorBot: true,
        webhookId: null,
      })
    ).toBe(false);

    // Should ACCEPT: followed announcement webhook messages (sent out of order to test chronological sort)
    expect(
      buffer.ingest({
        id: "m-part-2",
        channelId: "chan-patch-feed",
        content: "⏬ Part 2: Reinforced Armor nerfed below 90 FTD.",
        createdTimestamp: 2000,
        authorId: "official-webhook-author",
        authorBot: true,
        webhookId: "webhook-official-update-log",
      })
    ).toBe(true);

    expect(
      buffer.ingest({
        id: "m-part-1",
        channelId: "chan-patch-feed",
        content: "⏫ Part 1: Crypt Blade base damage increased to 26.5.",
        createdTimestamp: 1500,
        authorId: "official-webhook-author",
        authorBot: true,
        webhookId: "webhook-official-update-log",
      })
    ).toBe(true);

    expect(buffer.getPendingCount()).toBe(2);

    await new Promise((r) => setTimeout(r, 80));

    expect(flushed).toHaveLength(1);
    expect(flushed[0].messageIds).toEqual(["m-part-1", "m-part-2"]);
    expect(flushed[0].combinedLog).toBe(
      "⏫ Part 1: Crypt Blade base damage increased to 26.5.\n⏬ Part 2: Reinforced Armor nerfed below 90 FTD."
    );
  });

  it("parses Deepwoken emoji-coded patch notes into separate dbPatches and metaUpdates", () => {
    const rawPatch = [
      "Deepwoken Weekly Patch v2026.12.W5",
      "⏫ Crypt Blade base damage increased from 25 to 26.5.",
      "⚖️ Showstopper requirement changed from 40 Strength to 35 Strength.",
      "⏬ Jetstriker sprint acceleration slightly reduced in Chime PvP.",
      "💡 New Bloodrend synergy unlocked for aggressive posture builds.",
      "🩹 Fixed minor particle desync on Glacial Arc.",
    ].join("\n");

    const proposal = parsePatchLogDeterministic(rawPatch, "discord_webhook");
    expect(proposal.version).toBe("v2026.12.W5");

    // Hard DB patches extracted cleanly
    expect(proposal.dbPatches).toHaveLength(2);
    const cryptPatch = proposal.dbPatches.find((p) => p.entityId === "crypt-blade");
    const showstopperPatch = proposal.dbPatches.find((p) => p.entityId === "showstopper");
    expect(cryptPatch?.field).toBe("baseDamage");
    expect(cryptPatch?.newValue).toBe(26.5);
    expect(showstopperPatch?.field).toBe("statReqs");
    expect(showstopperPatch?.newValue).toEqual({ STR: 35 });

    // Rolling meta updates split cleanly (bugfix ignored)
    expect(proposal.metaUpdates.length).toBeGreaterThanOrEqual(4);
    expect(proposal.metaUpdates.some((m) => m.category === "Buff" && m.affectedEntities.includes("crypt-blade"))).toBe(true);
    expect(proposal.metaUpdates.some((m) => m.category === "Nerf" && m.affectedEntities.includes("jetstriker"))).toBe(true);
  });

  it("rejects unsigned/invalid HMAC requests on POST /api/admin/apply-patch and applies both 'all' and 'meta_only' payloads", async () => {
    process.env.ADMIN_SYNC_SECRET = TEST_SECRET;
    resetRuntimeStoresToSeed();

    const payload = {
      proposalId: "prop-test-1",
      version: "v2026.12.W5",
      mode: "all" as const,
      approvedBy: "Admin#1337",
      source: "discord_webhook" as const,
      summary: "Weekly test patch updating Showstopper req and Crypt Blade damage.",
      dbPatches: [
        {
          entityType: "talent" as const,
          entityId: "showstopper",
          entityName: "Showstopper",
          field: "statReqs" as const,
          newValue: { STR: 35 },
          confidence: 0.95,
          sourceQuote: "⚖️ Showstopper requirement changed from 40 Strength to 35 Strength.",
          reason: "Requirement reduced to 35 STR",
        },
      ],
      metaUpdates: [
        {
          title: "Showstopper 35 STR Buff",
          category: "Buff" as const,
          impact: "High" as const,
          summary: "Showstopper now only requires 35 Strength.",
          affectedEntities: ["showstopper"],
          guidanceForAI: "Budget 35 STR instead of 40 STR for Showstopper.",
        },
      ],
    };

    const rawBody = JSON.stringify(payload);

    // 1. Unsigned request -> 401
    const unsignedReq = new NextRequest("http://localhost:3000/api/admin/apply-patch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: rawBody,
    });
    const unsignedRes = await applyPatchRoute(unsignedReq);
    expect(unsignedRes.status).toBe(401);

    // 2. Bad signature -> 401
    const badSigReq = new NextRequest("http://localhost:3000/api/admin/apply-patch", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [PATCH_SIGNATURE_HEADER]: "sha256=deadbeef",
        [PATCH_TIMESTAMP_HEADER]: String(Math.floor(Date.now() / 1000)),
      },
      body: rawBody,
    });
    const badSigRes = await applyPatchRoute(badSigReq);
    expect(badSigRes.status).toBe(401);

    // 3. Valid HMAC "meta_only" payload -> updates Meta Standards, does NOT mutate Showstopper DB req (stays 40)
    const metaOnlyBody = JSON.stringify({ ...payload, proposalId: "prop-meta-only", mode: "meta_only" });
    const metaOnlySig = signPatchPayload(metaOnlyBody, TEST_SECRET);
    const metaOnlyReq = new NextRequest("http://localhost:3000/api/admin/apply-patch", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [PATCH_SIGNATURE_HEADER]: metaOnlySig.signature,
        [PATCH_TIMESTAMP_HEADER]: metaOnlySig.timestamp,
      },
      body: metaOnlyBody,
    });
    const metaOnlyRes = await applyPatchRoute(metaOnlyReq);
    expect(metaOnlyRes.status).toBe(200);
    const metaOnlyJson = (await metaOnlyRes.json()) as { appliedDbCount: number; appliedMetaCount: number };
    expect(metaOnlyJson.appliedDbCount).toBe(0);
    expect(metaOnlyJson.appliedMetaCount).toBe(1);
    expect(getGameDb().talents.find((t) => t.id === "showstopper")?.statReqs.STR).toBe(40);
    expect(getMetaStandards().version).toBe("v2026.12.W5");

    // 4. Valid HMAC "all" payload -> updates BOTH DB (Showstopper STR -> 35) and Meta Standards + Patch History
    const allSig = signPatchPayload(rawBody, TEST_SECRET);
    const allReq = new NextRequest("http://localhost:3000/api/admin/apply-patch", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [PATCH_SIGNATURE_HEADER]: allSig.signature,
        [PATCH_TIMESTAMP_HEADER]: allSig.timestamp,
      },
      body: rawBody,
    });
    const allRes = await applyPatchRoute(allReq);
    expect(allRes.status).toBe(200);
    const allJson = (await allRes.json()) as { appliedDbCount: number; appliedMetaCount: number };
    expect(allJson.appliedDbCount).toBe(1);
    expect(allJson.appliedMetaCount).toBe(1);
    expect(getGameDb().talents.find((t) => t.id === "showstopper")?.statReqs.STR).toBe(35);
    expect(getPatchHistory()[0].version).toBe("v2026.12.W5");
  });
});
