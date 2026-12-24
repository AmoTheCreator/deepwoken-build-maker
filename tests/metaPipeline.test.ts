import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import {
  DEFAULT_FILTER_CONSTRAINTS,
  SEED_GAME_DB,
  extractDeepwokenBuildIds,
  getSeedVerifiedBuilds,
  solveBuild,
} from "@deepwoken/shared";
import {
  PATCH_SIGNATURE_HEADER,
  PATCH_TIMESTAMP_HEADER,
  signPatchPayload,
} from "@deepwoken/shared/hmac";
import {
  YoutubeVideoCandidate,
  evaluateYoutubeCandidate,
} from "../apps/web/src/lib/meta/youtubeScraper";
import { mineMetaIntelligence } from "../apps/web/src/lib/meta/miner";
import { buildTrainingJsonlDataset } from "../apps/web/src/lib/meta/trainingExport";
import {
  getMetaSourcesConfig,
  getVerifiedBuilds,
  resetMetaStoreToSeed,
} from "../apps/web/src/lib/meta/store";
import { runBuildAgent } from "../apps/web/src/lib/ai/buildAgent";
import { POST as ingestBuildsRoute } from "../apps/web/src/app/api/meta/ingest-builds/route";
import { collectLinksFromDiscordPayload } from "../bot/src/buildCollector";

const TEST_SECRET = "deepwoken-meta-test-secret";

describe("30-Day YouTube, Discord & AI Meta-Build Pipeline", () => {
  afterEach(() => {
    resetMetaStoreToSeed();
    delete process.env.ADMIN_SYNC_SECRET;
  });

  it("extracts deepwoken.co links from YouTube description & top comments, enforces 30-day window, and rejects clickbait/troll videos", () => {
    const cfg = getMetaSourcesConfig();
    const now = Date.now();
    const recentIso = new Date(now - 4 * 24 * 60 * 60 * 1000).toISOString();
    const oldIso = new Date(now - 45 * 24 * 60 * 60 * 1000).toISOString();

    // 1. Valid priority PvE creator with link in pinned top comment (not description)
    const validCommentLinkVideo: YoutubeVideoCandidate = {
      videoId: "vidValid1",
      title: "BEST Wave 50 Diluvian Frostdraw Build (Post-Patch)",
      channelTitle: "Skipper Gripper",
      channelHandle: "@SkiperGripper",
      publishedAt: recentIso,
      description: "Full Layer 2 & Diluvian showcase! Check pinned comment for builder link.",
      topComments: ["Pinned build link: https://deepwoken.co/builder?id=ytSkipper99"],
      viewCount: 900, // priority creator exempt from minViews floor
      likeCount: 80,
    };
    const res1 = evaluateYoutubeCandidate(validCommentLinkVideo, cfg, now);
    expect(res1.accepted).toBe(true);
    expect(res1.isPriorityCreator).toBe(true);
    expect(res1.trustWeight).toBeGreaterThanOrEqual(2.0);
    expect(res1.extractedBuildIds).toEqual(["ytSkipper99"]);
    expect(res1.category).toBe("PvE");

    // 2. Rejects >30-day-old video
    const oldVideo: YoutubeVideoCandidate = {
      ...validCommentLinkVideo,
      videoId: "vidOld",
      publishedAt: oldIso,
    };
    const resOld = evaluateYoutubeCandidate(oldVideo, cfg, now);
    expect(resOld.accepted).toBe(false);
    expect(resOld.reason).toContain("30-day");

    // 3. Rejects clickbait / troll keyword titles ("troll", "freshie", "tier list")
    const trollVideo: YoutubeVideoCandidate = {
      ...validCommentLinkVideo,
      videoId: "vidTroll",
      title: "INSANE Troll Freshie Power 1 Meme Build!",
      description: "https://deepwoken.co/builder?id=trollBuild1",
    };
    const resTroll = evaluateYoutubeCandidate(trollVideo, cfg, now);
    expect(resTroll.accepted).toBe(false);
    expect(resTroll.reason?.toLowerCase()).toContain("clickbait/troll");

    // 4. Rejects low-engagement non-priority channel
    const lowEngVideo: YoutubeVideoCandidate = {
      videoId: "vidLowEng",
      title: "My Shadowcast Chime Build",
      channelTitle: "RandomFreshChannel",
      publishedAt: recentIso,
      description: "https://deepwoken.co/builder?id=lowEng123",
      topComments: [],
      viewCount: 120,
      likeCount: 1,
    };
    const resLow = evaluateYoutubeCandidate(lowEngVideo, cfg, now);
    expect(resLow.accepted).toBe(false);
    expect(resLow.reason).toContain("engagement");
  });

  it("extracts deepwoken.co links from pasted Discord chat dumps and DiscordChatExporter JSON, deduplicates, and verifies HMAC on /api/meta/ingest-builds", async () => {
    process.env.ADMIN_SYNC_SECRET = TEST_SECRET;
    resetMetaStoreToSeed();

    // 1. Raw multi-message Discord chat dump with duplicate ID
    const pastedDump = `
      [Chime Sweats] Top Shadowcast build: https://deepwoken.co/builder?id=discTest01
      [Chime Sweats] Reposting link: https://deepwoken.co/builder?id=discTest01
      [Skipper PvE] New Diluvian Layer 2 build: https://deepwoken.co/builder?id=discTest02
    `;
    const extractedRaw = extractDeepwokenBuildIds(pastedDump, "Discord Dump");
    expect(extractedRaw).toHaveLength(2);
    expect(extractedRaw.map((x) => x.buildId)).toEqual(["discTest01", "discTest02"]);
    expect(extractedRaw[0].category).toBe("PvP");
    expect(extractedRaw[1].category).toBe("PvE");

    // 2. DiscordChatExporter JSON format via bot collector
    const exporterJson = JSON.stringify({
      guild: { name: "Skipper Gripper PvE" },
      channel: { name: "diluvian-builds" },
      messages: [
        {
          timestamp: new Date().toISOString(),
          author: { name: "Skipper", nickname: "Skipper Gripper" },
          content: "Wave 50 Diluvian PvE Frostdraw: https://deepwoken.co/builder?id=expJson01",
        },
      ],
    });
    const botLinks = collectLinksFromDiscordPayload({
      channelId: "inbox-1",
      authorId: "owner-1",
      authorTag: "Owner#0001",
      authorBot: false,
      content: "",
      attachmentTexts: [exporterJson],
    });
    expect(botLinks).toHaveLength(1);
    expect(botLinks[0].buildId).toBe("expJson01");
    expect(botLinks[0].category).toBe("PvE");
    expect(botLinks[0].authorOrServer).toContain("Skipper Gripper PvE");

    // 3. HMAC-protected POST /api/meta/ingest-builds: unsigned -> 401
    const sampleSeed = getSeedVerifiedBuilds()[0];
    const ingestPayload = {
      submittedBy: "Owner#0001",
      source: "discord_inbox" as const,
      items: [
        {
          buildId: "newDiscordVerified99",
          source: "discord_inbox" as const,
          creatorOrServer: "Skipper Gripper PvE",
          category: "PvE" as const,
          tags: ["PvE", "Diluvian"],
          buildInput: {
            title: "Verified Discord Diluvian Build",
            focus: "PvE" as const,
            raceId: sampleSeed.raceId,
            originId: sampleSeed.originId,
            weaponId: sampleSeed.weapon,
            oathId: sampleSeed.oath,
            attunements: sampleSeed.attunements,
            murmurId: sampleSeed.murmurId,
            bellId: sampleSeed.bellId,
            enchantId: sampleSeed.enchantId,
            outfitId: sampleSeed.outfitId,
            traits: sampleSeed.traits,
            useShrineOfOrder: sampleSeed.useShrineOfOrder,
            preShrineInvested: sampleSeed.preShrineInvested,
            postShrineInvested: sampleSeed.postShrineInvested,
            preShrineTalentIds: sampleSeed.preShrineTalents,
            postShrineTalentIds: sampleSeed.postShrineTalents,
            mantraIds: sampleSeed.mantras,
          },
        },
        {
          // Duplicate existing seed ID -> skipped
          buildId: sampleSeed.buildId,
          source: "discord_inbox" as const,
          creatorOrServer: "Skipper Gripper PvE",
        },
      ],
    };

    const rawBody = JSON.stringify(ingestPayload);
    const unsignedReq = new NextRequest("http://localhost:3000/api/meta/ingest-builds", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: rawBody,
    });
    const unsignedRes = await ingestBuildsRoute(unsignedReq);
    expect(unsignedRes.status).toBe(401);

    // 4. Signed request -> 200 (1 added, 1 duplicate)
    const sig = signPatchPayload(rawBody, TEST_SECRET);
    const signedReq = new NextRequest("http://localhost:3000/api/meta/ingest-builds", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        [PATCH_SIGNATURE_HEADER]: sig.signature,
        [PATCH_TIMESTAMP_HEADER]: sig.timestamp,
      },
      body: rawBody,
    });
    const signedRes = await ingestBuildsRoute(signedReq);
    expect(signedRes.status).toBe(200);
    const json = (await signedRes.json()) as { added: number; duplicates: number; addedIds: string[] };
    expect(json.added).toBe(1);
    expect(json.duplicates).toBe(1);
    expect(json.addedIds).toEqual(["newDiscordVerified99"]);
    expect(getVerifiedBuilds().some((b) => b.buildId === "newDiscordVerified99")).toBe(true);
  });

  it("mines weighted PvP/PvE talent pick-rate tiers and dynamic Pre-Shrine stat cores while excluding >30d stale builds", () => {
    const builds = getSeedVerifiedBuilds();
    const report = mineMetaIntelligence(builds, SEED_GAME_DB, 30);

    expect(report.totalVerifiedBuilds).toBe(17);
    expect(report.active30DayBuilds).toBe(16);
    expect(report.staleBuilds).toBe(1);

    // Core meta talents like Exoskeleton and To the Finish should be S-Tier / Core in both PvP and PvE
    const exoPvp = report.pvpTalentTiers.find((t) => t.talentId === "exoskeleton");
    const exoPve = report.pveTalentTiers.find((t) => t.talentId === "exoskeleton");
    expect(exoPvp?.tier).toBe("S-Tier / Core");
    expect(exoPve?.tier).toBe("S-Tier / Core");
    expect(exoPvp?.conditionalPickRate).toBeGreaterThanOrEqual(0.45);

    // Unused filler talent like Glass Cannon should be Filler / Avoid
    const glassPvp = report.pvpTalentTiers.find((t) => t.talentId === "glass-cannon");
    expect(glassPvp?.tier).toBe("Filler / Avoid");
    expect(glassPvp?.conditionalPickRate).toBe(0);

    // Dynamic Pre-Shrine Stat Cores clustered from recent builds
    expect(report.statCores.length).toBeGreaterThan(0);
    expect(report.statCores.some((c) => c.focus === "PvP")).toBe(true);
    expect(report.statCores.some((c) => c.focus === "PvE")).toBe(true);
  });

  it("exports solver-verified QLoRA JSONL train/val datasets with 0 illegal records", () => {
    const builds = getSeedVerifiedBuilds();
    const dataset = buildTrainingJsonlDataset(builds, SEED_GAME_DB, { includeStale: false, valRatio: 0.2 });

    expect(dataset.skippedCount).toBe(0);
    expect(dataset.trainRecords.length + dataset.valRecords.length).toBe(16);

    const lines = dataset.trainJsonl.split("\n").filter(Boolean);
    expect(lines.length).toBe(dataset.trainRecords.length);

    for (const line of lines) {
      const parsed = JSON.parse(line) as { messages: Array<{ role: string; content: string }> };
      expect(parsed.messages).toHaveLength(3);
      expect(parsed.messages[0].role).toBe("system");
      expect(parsed.messages[1].role).toBe("user");
      expect(parsed.messages[2].role).toBe("assistant");
      const assistantBlueprint = JSON.parse(parsed.messages[2].content);
      expect(assistantBlueprint.weaponId).toBeTruthy();
      expect(assistantBlueprint.oathId).toBeTruthy();
    }
  });

  it("injects top 3+ matching recent 30-day meta builds into /ai strategist and passes all solver.ts checks", async () => {
    let receivedMetaRefCount = 0;

    const result = await runBuildAgent({
      prompt: "Layer 2 PvE Diluvian Frostdraw build with Gran Sudaruska and Dawnwalker",
      constraints: {
        ...DEFAULT_FILTER_CONSTRAINTS,
        focus: "PvE",
        lockedPrimaryAttunement: "FRS",
        lockedOathId: "dawnwalker",
      },
      strategistOverride: async (ctx) => {
        receivedMetaRefCount = ctx.metaReferences.length;
        expect(ctx.metaReferences.length).toBeGreaterThanOrEqual(3);
        expect(ctx.statCores.length).toBeGreaterThan(0);
        // Adapt the top verified PvE reference blueprint cleanly
        const top = ctx.metaReferences[0].build;
        return {
          blueprint: {
            title: "Meta-Adapted Diluvian Gran Sudaruska",
            focus: "PvE",
            raceId: top.raceId,
            originId: top.originId,
            weaponId: top.weapon,
            oathId: "dawnwalker",
            attunements: ["FRS"],
            murmurId: top.murmurId,
            bellId: top.bellId,
            enchantId: top.enchantId,
            useShrineOfOrder: true,
            preShrineTalentIds: top.preShrineTalents,
            postShrineTalentIds: top.postShrineTalents,
            mantraIds: top.mantras,
            synergyNotes: ["Adapted from top 30-day verified PvE builds"],
            reasoning: "Built using mined PvE stat core and S-tier Frostdraw talents",
            wikiCitations: ctx.wikiCitations,
          },
        };
      },
    });

    expect(receivedMetaRefCount).toBeGreaterThanOrEqual(3);
    expect(result.metaReferences?.length).toBeGreaterThanOrEqual(3);
    expect(result.solver.valid).toBe(true);
    expect(result.solver.pointsUsed).toBeLessThanOrEqual(330);
    expect(solveBuild(result.build, SEED_GAME_DB, { ...DEFAULT_FILTER_CONSTRAINTS, focus: "PvE" }).valid).toBe(true);
  });
});
