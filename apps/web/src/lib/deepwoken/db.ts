import fs from "node:fs";
import path from "node:path";
import {
  ApplyPatchPayload,
  DbPatchOperation,
  GameDatabase,
  MetaStandardEntry,
  MetaStandardsStore,
  Oath,
  PatchHistoryRecord,
  SEED_GAME_DB,
  SEED_META_STANDARDS,
  SEED_PATCH_HISTORY,
  StatKey,
  Talent,
  Weapon,
} from "@deepwoken/shared";

function resolveDataDir(): string {
  if (process.env.K_SERVICE) {
    const tmpDir = "/tmp/deepwoken-data";
    fs.mkdirSync(tmpDir, { recursive: true });
    return tmpDir;
  }
  // Support running from monorepo root (vitest/tsx) or apps/web (Next.js)
  const candidates = [
    path.resolve(process.cwd(), "src/data"),
    path.resolve(process.cwd(), "apps/web/src/data"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.dirname(dir))) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      return dir;
    }
  }
  const fallback = path.resolve(process.cwd(), "data");
  fs.mkdirSync(fallback, { recursive: true });
  return fallback;
}

const DATA_DIR = resolveDataDir();
const GAME_DB_FILE = path.join(DATA_DIR, "runtime-game-db.json");
const META_FILE = path.join(DATA_DIR, "runtime-meta-standards.json");
const HISTORY_FILE = path.join(DATA_DIR, "runtime-patch-history.json");

let dbCache: GameDatabase | null = null;
let metaCache: MetaStandardsStore | null = null;
let historyCache: PatchHistoryRecord[] | null = null;

function deepClone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val));
}

export function invalidateDbCaches(): void {
  dbCache = null;
  metaCache = null;
  historyCache = null;
}

export function getGameDb(): GameDatabase {
  if (dbCache) return dbCache;
  if (fs.existsSync(GAME_DB_FILE)) {
    try {
      const loaded = JSON.parse(fs.readFileSync(GAME_DB_FILE, "utf8")) as GameDatabase;
      // Backfill any newly added seed collections/items without overwriting patched stats
      if (!loaded.outfits?.length) loaded.outfits = deepClone(SEED_GAME_DB.outfits);
      if (!loaded.boons?.length) loaded.boons = deepClone(SEED_GAME_DB.boons);
      if (!loaded.flaws?.length) loaded.flaws = deepClone(SEED_GAME_DB.flaws);
      const existingMantraIds = new Set(loaded.mantras.map((m) => m.id));
      for (const m of SEED_GAME_DB.mantras) {
        if (!existingMantraIds.has(m.id)) loaded.mantras.push(deepClone(m));
      }
      dbCache = loaded;
      return dbCache;
    } catch {
      // Fallback to seed on corrupted runtime file
    }
  }
  dbCache = deepClone(SEED_GAME_DB);
  fs.writeFileSync(GAME_DB_FILE, JSON.stringify(dbCache, null, 2), "utf8");
  return dbCache;
}

export function saveGameDb(db: GameDatabase): void {
  fs.writeFileSync(GAME_DB_FILE, JSON.stringify(db, null, 2), "utf8");
  dbCache = db;
}

export function getMetaStandards(): MetaStandardsStore {
  if (metaCache) return metaCache;
  if (fs.existsSync(META_FILE)) {
    try {
      metaCache = JSON.parse(fs.readFileSync(META_FILE, "utf8")) as MetaStandardsStore;
      return metaCache;
    } catch {
      // Fallback to seed
    }
  }
  metaCache = deepClone(SEED_META_STANDARDS);
  fs.writeFileSync(META_FILE, JSON.stringify(metaCache, null, 2), "utf8");
  return metaCache;
}

export function saveMetaStandards(meta: MetaStandardsStore): void {
  fs.writeFileSync(META_FILE, JSON.stringify(meta, null, 2), "utf8");
  metaCache = meta;
}

export function getPatchHistory(): PatchHistoryRecord[] {
  if (historyCache) return historyCache;
  if (fs.existsSync(HISTORY_FILE)) {
    try {
      historyCache = JSON.parse(fs.readFileSync(HISTORY_FILE, "utf8")) as PatchHistoryRecord[];
      return historyCache;
    } catch {
      // Fallback to seed
    }
  }
  historyCache = deepClone(SEED_PATCH_HISTORY);
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(historyCache, null, 2), "utf8");
  return historyCache;
}

export function savePatchHistory(history: PatchHistoryRecord[]): void {
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(history, null, 2), "utf8");
  historyCache = history;
}

export function resetRuntimeStoresToSeed(): void {
  saveGameDb(deepClone(SEED_GAME_DB));
  saveMetaStandards(deepClone(SEED_META_STANDARDS));
  savePatchHistory(deepClone(SEED_PATCH_HISTORY));
}

/**
 * Applies an approved patch payload from the Discord bot or Wiki fallback to the runtime store.
 */
export function applyApprovedPatch(payload: ApplyPatchPayload): {
  historyRecord: PatchHistoryRecord;
  appliedDbCount: number;
  appliedMetaCount: number;
} {
  const db = deepClone(getGameDb());
  const meta = deepClone(getMetaStandards());
  const history = deepClone(getPatchHistory());
  const nowIso = new Date().toISOString();

  const appliedDbPatches: DbPatchOperation[] = [];

  if (payload.mode === "all") {
    for (const op of payload.dbPatches) {
      let target: Record<string, unknown> | undefined;
      if (op.entityType === "talent") {
        target = db.talents.find(
          (t) => t.id === op.entityId || t.name.toLowerCase() === op.entityName.toLowerCase()
        ) as unknown as Record<string, unknown> | undefined;
      } else if (op.entityType === "weapon") {
        target = db.weapons.find(
          (w) => w.id === op.entityId || w.name.toLowerCase() === op.entityName.toLowerCase()
        ) as unknown as Record<string, unknown> | undefined;
      } else if (op.entityType === "oath") {
        target = db.oaths.find(
          (o) => o.id === op.entityId || o.name.toLowerCase() === op.entityName.toLowerCase()
        ) as unknown as Record<string, unknown> | undefined;
      } else if (op.entityType === "mantra") {
        target = db.mantras.find(
          (m) => m.id === op.entityId || m.name.toLowerCase() === op.entityName.toLowerCase()
        ) as unknown as Record<string, unknown> | undefined;
      }

      if (target) {
        const prev = deepClone(target[op.field]);
        if (op.field === "statReqs" && typeof op.newValue === "object" && op.newValue !== null) {
          target[op.field] = {
            ...(typeof prev === "object" && prev !== null ? (prev as Record<string, number>) : {}),
            ...(op.newValue as Record<string, number>),
          };
        } else {
          target[op.field] = op.newValue;
        }
        appliedDbPatches.push({ ...op, previousValue: prev, newValue: op.newValue });
      }
    }
    db.metaVersion = payload.version;
    db.lastUpdated = nowIso;
    saveGameDb(db);
  }

  const appliedMetaUpdates: MetaStandardEntry[] = payload.metaUpdates.map((entry, idx) => ({
    ...entry,
    id: `meta-${payload.proposalId}-${idx + 1}`,
    addedAt: nowIso,
    patchVersion: payload.version,
  }));

  if (appliedMetaUpdates.length > 0) {
    meta.version = payload.version;
    meta.lastPatchedAt = nowIso;
    meta.summary = payload.summary;
    // Prepend newest meta updates while keeping rolling window of 25 entries
    meta.entries = [...appliedMetaUpdates, ...meta.entries].slice(0, 25);
    saveMetaStandards(meta);
  } else {
    meta.version = payload.version;
    meta.lastPatchedAt = nowIso;
    saveMetaStandards(meta);
  }

  const historyRecord: PatchHistoryRecord = {
    id: payload.proposalId,
    version: payload.version,
    appliedAt: nowIso,
    mode: payload.mode,
    approvedBy: payload.approvedBy,
    source: payload.source,
    summary: payload.summary,
    appliedDbPatches,
    appliedMetaUpdates,
  };

  history.unshift(historyRecord);
  savePatchHistory(history.slice(0, 50));
  invalidateDbCaches();

  return {
    historyRecord,
    appliedDbCount: appliedDbPatches.length,
    appliedMetaCount: appliedMetaUpdates.length,
  };
}

// ============================================================================
// Deterministic Query Tools Exposed to the AI Strategist
// ============================================================================

export function searchTalents(params: {
  query?: string;
  stat?: StatKey;
  maxReq?: number;
  tag?: string;
  excludeNerfedOnDrop?: boolean;
  limit?: number;
}): Talent[] {
  const db = getGameDb();
  const q = params.query?.toLowerCase().trim();
  const tag = params.tag?.toLowerCase().trim();

  return db.talents
    .filter((t) => {
      if (params.excludeNerfedOnDrop && t.nerfedOnStatDrop) return false;
      if (params.stat) {
        const req = t.statReqs[params.stat];
        if (req === undefined) return false;
        if (params.maxReq !== undefined && req > params.maxReq) return false;
      }
      if (tag && !t.tags.some((tg) => tg.toLowerCase().includes(tag))) return false;
      if (q) {
        const hay = `${t.name} ${t.category} ${t.description} ${t.tags.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .slice(0, params.limit ?? 20);
}

export function getWeapon(queryOrId: string): Weapon | undefined {
  const db = getGameDb();
  const q = queryOrId.toLowerCase().trim();
  return db.weapons.find((w) => w.id === q || w.name.toLowerCase() === q || w.name.toLowerCase().includes(q));
}

export function getOath(queryOrId: string): Oath | undefined {
  const db = getGameDb();
  const q = queryOrId.toLowerCase().trim();
  return db.oaths.find((o) => o.id === q || o.name.toLowerCase() === q || o.name.toLowerCase().includes(q));
}

export function checkTalentConflicts(talentIds: string[]): {
  hasConflicts: boolean;
  conflicts: Array<{ a: string; b: string; reason: string }>;
  missingPrerequisites: Array<{ talentId: string; missing: string[] }>;
} {
  const db = getGameDb();
  const idSet = new Set(talentIds);
  const conflicts: Array<{ a: string; b: string; reason: string }> = [];
  const missingPrerequisites: Array<{ talentId: string; missing: string[] }> = [];
  const seen = new Set<string>();

  for (const tid of talentIds) {
    const t = db.talents.find((x) => x.id === tid);
    if (!t) continue;
    for (const ex of t.mutuallyExclusiveWith ?? []) {
      if (idSet.has(ex)) {
        const pair = [tid, ex].sort().join("::");
        if (!seen.has(pair)) {
          seen.add(pair);
          conflicts.push({
            a: tid,
            b: ex,
            reason: `"${t.name}" is mutually exclusive with "${db.talents.find((x) => x.id === ex)?.name ?? ex}".`,
          });
        }
      }
    }
    const missing = (t.prerequisites ?? []).filter((p) => !idSet.has(p));
    if (missing.length > 0) {
      missingPrerequisites.push({ talentId: tid, missing });
    }
  }

  return {
    hasConflicts: conflicts.length > 0 || missingPrerequisites.length > 0,
    conflicts,
    missingPrerequisites,
  };
}

export function getCurrentMetaStandards(): MetaStandardsStore {
  return getMetaStandards();
}
