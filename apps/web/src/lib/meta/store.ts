import fs from "node:fs";
import path from "node:path";
import {
  BuildFocus,
  BuildInput,
  GameDatabase,
  MetaIntelligenceReport,
  MetaSourcesConfig,
  VerifiedMetaBuild,
  buildInputToVerifiedMetaBuild,
  normalizeDeepwokenCoApiPayload,
} from "@deepwoken/shared";
import { getSeedVerifiedBuilds } from "@deepwoken/shared";
import { getGameDb } from "../deepwoken/db";
import { mineMetaIntelligence } from "./miner";

function resolveMetaDir(): string {
  if (process.env.K_SERVICE) {
    const tmpDir = "/tmp/deepwoken-data/meta";
    fs.mkdirSync(tmpDir, { recursive: true });
    return tmpDir;
  }
  const candidates = [
    path.resolve(process.cwd(), "data/meta"),
    path.resolve(process.cwd(), "../../data/meta"),
  ];
  for (const dir of candidates) {
    const parent = path.dirname(path.dirname(dir));
    if (fs.existsSync(path.join(parent, "package.json"))) {
      fs.mkdirSync(dir, { recursive: true });
      return dir;
    }
  }
  const fallback = path.resolve(process.cwd(), "data/meta");
  fs.mkdirSync(fallback, { recursive: true });
  return fallback;
}

function resolveSourcesConfigPath(): string {
  const candidates = [
    path.resolve(process.cwd(), "config/meta-sources.json"),
    path.resolve(process.cwd(), "../../config/meta-sources.json"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

const META_DIR = resolveMetaDir();
const VERIFIED_BUILDS_FILE = path.join(META_DIR, "verified_builds.json");
const SEED_BUILDS_FILE = path.join(META_DIR, "seed_verified_builds.json");
const INTELLIGENCE_FILE = path.join(META_DIR, "meta_intelligence.json");

let buildsCache: VerifiedMetaBuild[] | null = null;
let intelligenceCache: MetaIntelligenceReport | null = null;

export function invalidateMetaCaches(): void {
  buildsCache = null;
  intelligenceCache = null;
}

export function getMetaSourcesConfig(): MetaSourcesConfig {
  const cfgPath = resolveSourcesConfigPath();
  if (fs.existsSync(cfgPath)) {
    try {
      return JSON.parse(fs.readFileSync(cfgPath, "utf8")) as MetaSourcesConfig;
    } catch {
      // fall through
    }
  }
  return {
    windowDays: 30,
    engagement: { minViews: 1500, minLikeRatio: 0.025 },
    excludeKeywords: [
      "troll",
      "meme",
      "joke",
      "cosplay",
      "freshie",
      "power 1",
      "level 1",
      "no talents",
      "funny moments",
      "tier list",
      "montage only",
      "patch notes",
      "update review",
      "unobtainable",
    ],
    priorityChannels: [
      { handle: "@SkiperGripper", name: "Skipper Gripper", focus: "PvE", trustWeight: 2.2 },
      { handle: "@ladithebess", name: "ladithebess", focus: "PvP", trustWeight: 2.2 },
      { handle: "TheRealPunchee", name: "TheRealPunchee", focus: "PvP", trustWeight: 2.1 },
    ],
    searchQueries: ["Deepwoken Chime build", "Deepwoken PvE build", "Deepwoken Diluvian build"],
  };
}

function refreshStaleness(builds: VerifiedMetaBuild[], windowDays = 30): VerifiedMetaBuild[] {
  const cutoffMs = Date.now() - windowDays * 24 * 60 * 60 * 1000;
  return builds.map((b) => {
    const pubMs = new Date(b.publishedAt).getTime();
    const stale = Number.isFinite(pubMs) ? pubMs < cutoffMs : b.stale;
    return { ...b, stale };
  });
}

export function getVerifiedBuilds(): VerifiedMetaBuild[] {
  if (buildsCache) return buildsCache;

  const cfg = getMetaSourcesConfig();
  if (fs.existsSync(VERIFIED_BUILDS_FILE)) {
    try {
      const loaded = JSON.parse(fs.readFileSync(VERIFIED_BUILDS_FILE, "utf8")) as VerifiedMetaBuild[];
      if (Array.isArray(loaded) && loaded.length > 0) {
        buildsCache = refreshStaleness(loaded, cfg.windowDays);
        return buildsCache;
      }
    } catch {
      // hydrate from seed
    }
  }

  let initial: VerifiedMetaBuild[];
  if (fs.existsSync(SEED_BUILDS_FILE)) {
    try {
      initial = JSON.parse(fs.readFileSync(SEED_BUILDS_FILE, "utf8")) as VerifiedMetaBuild[];
    } catch {
      initial = getSeedVerifiedBuilds();
    }
  } else {
    initial = getSeedVerifiedBuilds();
    fs.writeFileSync(SEED_BUILDS_FILE, JSON.stringify(initial, null, 2), "utf8");
  }

  buildsCache = refreshStaleness(initial, cfg.windowDays);
  fs.writeFileSync(VERIFIED_BUILDS_FILE, JSON.stringify(buildsCache, null, 2), "utf8");
  return buildsCache;
}

export function saveVerifiedBuilds(builds: VerifiedMetaBuild[]): MetaIntelligenceReport {
  const cfg = getMetaSourcesConfig();
  const normalized = refreshStaleness(builds, cfg.windowDays);
  fs.writeFileSync(VERIFIED_BUILDS_FILE, JSON.stringify(normalized, null, 2), "utf8");
  buildsCache = normalized;

  const report = mineMetaIntelligence(normalized, getGameDb(), cfg.windowDays);
  fs.writeFileSync(INTELLIGENCE_FILE, JSON.stringify(report, null, 2), "utf8");
  intelligenceCache = report;
  return report;
}

export function getMetaIntelligence(): MetaIntelligenceReport {
  if (intelligenceCache) return intelligenceCache;
  const builds = getVerifiedBuilds();
  const cfg = getMetaSourcesConfig();
  const report = mineMetaIntelligence(builds, getGameDb(), cfg.windowDays);
  fs.writeFileSync(INTELLIGENCE_FILE, JSON.stringify(report, null, 2), "utf8");
  intelligenceCache = report;
  return report;
}

export function resetMetaStoreToSeed(): void {
  const seed = getSeedVerifiedBuilds();
  fs.writeFileSync(SEED_BUILDS_FILE, JSON.stringify(seed, null, 2), "utf8");
  saveVerifiedBuilds(seed);
}

/**
 * Fetches a build from https://api.deepwoken.co/build?id=<ID> and normalizes it.
 * Falls back cleanly to a matching local verified build if the external API is unreachable/offline.
 */
export async function fetchDeepwokenCoBuildById(
  buildId: string,
  hintFocus: BuildFocus = "PvP",
  db: GameDatabase = getGameDb()
): Promise<{ build: BuildInput; origin: "api.deepwoken.co" | "local_meta_cache" } | null> {
  // 1. Try live api.deepwoken.co
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(`https://api.deepwoken.co/build?id=${encodeURIComponent(buildId)}`, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    clearTimeout(timer);
    if (res.ok) {
      const raw = (await res.json()) as Record<string, unknown>;
      if (raw && typeof raw === "object" && (raw.attributes || raw.stats || raw.content)) {
        return {
          build: normalizeDeepwokenCoApiPayload(raw, db, hintFocus),
          origin: "api.deepwoken.co",
        };
      }
    }
  } catch {
    // Graceful fallback when sandbox/offline
  }

  // 2. Fallback: check local verified meta builds by buildId
  const local = getVerifiedBuilds().find((b) => b.buildId.toLowerCase() === buildId.toLowerCase());
  if (local) {
    return {
      origin: "local_meta_cache",
      build: {
        title: local.title,
        focus: local.category,
        raceId: local.raceId,
        originId: local.originId,
        weaponId: local.weapon,
        oathId: local.oath,
        attunements: local.attunements,
        murmurId: local.murmurId,
        bellId: local.bellId,
        enchantId: local.enchantId,
        outfitId: local.outfitId,
        boonIds: local.boonIds ?? ["steadfast", "autodidact"],
        flawIds: local.flawIds ?? ["simple", "vegetarian"],
        traits: local.traits,
        useShrineOfOrder: local.useShrineOfOrder,
        preShrineInvested: local.preShrineInvested,
        postShrineInvested: local.postShrineInvested,
        shrineOfMasteryAdjustments: {},
        preShrineTalentIds: local.preShrineTalents,
        postShrineTalentIds: local.postShrineTalents,
        mantraIds: local.mantras,
      },
    };
  }

  return null;
}

/**
 * Ingests a batch of candidate builds (either with pre-validated BuildInput or by fetching buildId),
 * deduplicates by buildId, rejects non-Power-20/invalid builds via solver.ts, and recomputes Meta Intelligence.
 */
export async function ingestCandidateBuilds(
  items: Array<{
    buildId: string;
    source: VerifiedMetaBuild["source"];
    creatorOrServer: string;
    sourceUrl?: string;
    publishedAt?: string;
    trustWeight?: number;
    category?: BuildFocus;
    tags?: string[];
    notes?: string;
    buildInput?: BuildInput;
  }>
): Promise<{
  added: number;
  duplicates: number;
  rejected: number;
  addedIds: string[];
  rejectedReasons: Array<{ buildId: string; reason: string }>;
  intelligence: MetaIntelligenceReport;
}> {
  const db = getGameDb();
  const existing = [...getVerifiedBuilds()];
  const existingIds = new Set(existing.map((b) => b.buildId));

  let added = 0;
  let duplicates = 0;
  let rejected = 0;
  const addedIds: string[] = [];
  const rejectedReasons: Array<{ buildId: string; reason: string }> = [];

  for (const item of items) {
    if (existingIds.has(item.buildId)) {
      duplicates++;
      continue;
    }

    let candidateInput = item.buildInput;
    if (!candidateInput) {
      const fetched = await fetchDeepwokenCoBuildById(item.buildId, item.category ?? "PvP", db);
      if (!fetched) {
        rejected++;
        rejectedReasons.push({
          buildId: item.buildId,
          reason: "Could not fetch build JSON from api.deepwoken.co (offline or unknown ID).",
        });
        continue;
      }
      candidateInput = fetched.build;
    }

    const verified = buildInputToVerifiedMetaBuild({
      buildId: item.buildId,
      build: candidateInput,
      db,
      source: item.source,
      creatorOrServer: item.creatorOrServer,
      sourceUrl: item.sourceUrl,
      publishedAt: item.publishedAt,
      trustWeight: item.trustWeight,
      tags: item.tags,
      notes: item.notes,
    });

    if (!verified) {
      rejected++;
      rejectedReasons.push({
        buildId: item.buildId,
        reason: "Failed solver.ts verification (incomplete, non-Power-20, or over 330-point budget).",
      });
      continue;
    }

    existing.unshift(verified);
    existingIds.add(item.buildId);
    added++;
    addedIds.push(item.buildId);
  }

  const intelligence = saveVerifiedBuilds(existing);
  return { added, duplicates, rejected, addedIds, rejectedReasons, intelligence };
}
