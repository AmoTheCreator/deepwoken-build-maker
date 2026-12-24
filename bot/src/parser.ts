import crypto from "node:crypto";
import {
  ALL_STATS,
  DbPatchOperation,
  GameDatabase,
  PatchProposal,
  SEED_GAME_DB,
  STAT_LABELS,
  StatKey,
} from "@deepwoken/shared";

const STAT_ALIASES: Record<string, StatKey> = {
  str: "STR",
  strength: "STR",
  ftd: "FTD",
  fortitude: "FTD",
  agl: "AGL",
  agility: "AGL",
  int: "INT",
  intelligence: "INT",
  wil: "WIL",
  willpower: "WIL",
  cha: "CHA",
  charisma: "CHA",
  hvy: "HVY",
  heavy: "HVY",
  "heavy weapon": "HVY",
  med: "MED",
  medium: "MED",
  "medium weapon": "MED",
  lht: "LHT",
  light: "LHT",
  "light weapon": "LHT",
  flm: "FLM",
  flamecharm: "FLM",
  frs: "FRS",
  frostdraw: "FRS",
  thd: "THD",
  thundercall: "THD",
  gal: "GAL",
  galebreathe: "GAL",
  sdw: "SDW",
  shadowcast: "SDW",
  irn: "IRN",
  ironsing: "IRN",
  bld: "BLD",
  bloodrend: "BLD",
};

function detectStatKey(text: string): StatKey | null {
  const lower = text.toLowerCase();
  for (const [alias, key] of Object.entries(STAT_ALIASES)) {
    if (new RegExp(`\\b${alias}\\b`, "i").test(lower)) {
      return key;
    }
  }
  for (const k of ALL_STATS) {
    if (lower.includes(STAT_LABELS[k].toLowerCase())) return k;
  }
  return null;
}

function findMatchingEntity(
  line: string,
  db: GameDatabase
): { entityType: DbPatchOperation["entityType"]; id: string; name: string; currentReqs?: Record<string, number>; currentBaseDamage?: number } | null {
  const lower = line.toLowerCase();

  for (const t of db.talents) {
    if (lower.includes(t.name.toLowerCase())) {
      return { entityType: "talent", id: t.id, name: t.name, currentReqs: t.statReqs as Record<string, number> };
    }
  }
  for (const w of db.weapons) {
    if (lower.includes(w.name.toLowerCase())) {
      return {
        entityType: "weapon",
        id: w.id,
        name: w.name,
        currentReqs: w.statReqs as Record<string, number>,
        currentBaseDamage: w.baseDamage,
      };
    }
  }
  for (const o of db.oaths) {
    if (lower.includes(o.name.toLowerCase())) {
      return { entityType: "oath", id: o.id, name: o.name, currentReqs: o.statReqs as Record<string, number> };
    }
  }
  for (const m of db.mantras) {
    if (lower.includes(m.name.toLowerCase())) {
      return { entityType: "mantra", id: m.id, name: m.name, currentReqs: m.statReqs as Record<string, number> };
    }
  }
  return null;
}

function detectVersionTag(rawLog: string): string {
  const explicit = rawLog.match(/\b(v?\d{4}\.\d{2}\.W\d+|v\d+\.\d+(?:\.\d+)?)\b/i);
  if (explicit) return explicit[1].startsWith("v") ? explicit[1] : `v${explicit[1]}`;
  const now = new Date();
  const week = Math.min(5, Math.ceil(now.getUTCDate() / 7));
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `v${now.getUTCFullYear()}.${mm}.W${week}.${String(now.getUTCDate()).padStart(2, "0")}`;
}

/**
 * Deterministic emoji-coded Deepwoken patch parser:
 * Recognizes ⏫ (buff), ⏬ (nerf), ⚖️ (rework/req change), 💡 (new content), 🩹 (bugfix)
 * and splits updates cleanly into dbPatches (hard DB requirement/damage changes) and
 * metaUpdates (rolling Meta Standards for AI Strategist).
 */
export function parsePatchLogDeterministic(
  rawLog: string,
  source: PatchProposal["source"] = "discord_webhook",
  db: GameDatabase = SEED_GAME_DB
): PatchProposal {
  const lines = rawLog
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const dbPatches: DbPatchOperation[] = [];
  const metaUpdates: PatchProposal["metaUpdates"] = [];
  const ambiguousWarnings: string[] = [];

  for (const line of lines) {
    const isBuff = line.includes("⏫");
    const isNerf = line.includes("⏬");
    const isRework = line.includes("⚖️") || line.includes("⚖");
    const isNew = line.includes("💡");
    const isBugfix = line.includes("🩹");

    if (!isBuff && !isNerf && !isRework && !isNew && !isBugfix) {
      continue;
    }
    // Bugfixes rarely change build meta or stat requirements unless explicit
    if (isBugfix && !/requirement|req|damage|scaling/i.test(line)) {
      continue;
    }

    const cleanLine = line.replace(/[⏫⏬⚖️⚖💡🩹]/gu, "").replace(/^[-•*]\s*/, "").trim();
    const entity = findMatchingEntity(cleanLine, db);

    // 1. Check for explicit stat requirement change (e.g., "requirement changed from 40 Strength to 35 Strength", "req lowered to 75 HVY", "now requires 45 Agility")
    const reqArrowMatch = cleanLine.match(
      /(?:requirement|req|requires)\s*(?:changed|lowered|reduced|increased|raised|moved)?\s*(?:from\s+\d+\s+[a-z\s]+)?(?:to|->|→|:)?\s*(\d+)\s+([a-z]+)/i
    );
    const shortReqMatch = cleanLine.match(/(\d+)\s*(?:->|→|to)\s*(\d+)\s+([a-z]+)/i);

    let extractedDbPatch = false;

    if (entity && (reqArrowMatch || shortReqMatch)) {
      const targetVal = Number(reqArrowMatch ? reqArrowMatch[1] : shortReqMatch![2]);
      const statWord = reqArrowMatch ? reqArrowMatch[2] : shortReqMatch![3];
      const statKey = detectStatKey(statWord) ?? detectStatKey(cleanLine);

      if (statKey && Number.isFinite(targetVal) && targetVal >= 0 && targetVal <= 100) {
        dbPatches.push({
          entityType: entity.entityType,
          entityId: entity.id,
          entityName: entity.name,
          field: "statReqs",
          previousValue: entity.currentReqs,
          newValue: { [statKey]: targetVal },
          confidence: 0.94,
          sourceQuote: line,
          reason: `${entity.name} ${STAT_LABELS[statKey]} requirement updated to ${targetVal}.`,
        });
        extractedDbPatch = true;
      }
    }

    // 2. Check for explicit weapon base damage change (e.g., "base damage increased from 25 to 26.5")
    const dmgMatch = cleanLine.match(
      /base\s+damage\s*(?:increased|buffed|nerfed|reduced|changed)?\s*(?:from\s+\d+(?:\.\d+)?\s+)?(?:to|->|→)\s*(\d+(?:\.\d+)?)/i
    );
    if (entity && entity.entityType === "weapon" && dmgMatch) {
      const nextDmg = Number(dmgMatch[1]);
      if (Number.isFinite(nextDmg) && nextDmg > 0 && nextDmg < 100) {
        dbPatches.push({
          entityType: "weapon",
          entityId: entity.id,
          entityName: entity.name,
          field: "baseDamage",
          previousValue: entity.currentBaseDamage,
          newValue: nextDmg,
          confidence: 0.92,
          sourceQuote: line,
          reason: `${entity.name} base damage adjusted to ${nextDmg}.`,
        });
        extractedDbPatch = true;
      }
    }

    // 3. Emit rolling Meta Standards update for buffs, nerfs, reworks, or new content
    const category: PatchProposal["metaUpdates"][number]["category"] = isBuff
      ? "Buff"
      : isNerf
      ? "Nerf"
      : isRework
      ? "Rework"
      : "Synergy";

    const impact: "High" | "Medium" | "Low" =
      extractedDbPatch || /major|significant|rework|posture|shrine|level 5|penetration/i.test(cleanLine)
        ? "High"
        : isBuff || isNerf
        ? "Medium"
        : "Low";

    if (entity || isBuff || isNerf || isRework || isNew) {
      const title = entity
        ? `${entity.name} ${category}`
        : cleanLine.slice(0, 52) + (cleanLine.length > 52 ? "..." : "");

      const guidanceForAI = isBuff
        ? `Prioritize ${entity ? entity.name : "this buffed option"} when matching user archetypes: ${cleanLine}`
        : isNerf
        ? `De-prioritize or work around ${entity ? entity.name : "this nerfed mechanic"} unless explicitly requested: ${cleanLine}`
        : `Account for updated mechanics on ${entity ? entity.name : "this change"}: ${cleanLine}`;

      metaUpdates.push({
        title,
        category,
        impact,
        summary: cleanLine,
        affectedEntities: entity ? [entity.id] : [],
        guidanceForAI,
      });
    }

    // 4. Flag ambiguous requirement lines that didn't map cleanly to a DB entity
    if (!extractedDbPatch && /requirement|req|prerequisite|cap|shrine/i.test(cleanLine)) {
      ambiguousWarnings.push(
        `Ambiguous requirement/mechanic change needs manual review: "${line}"`
      );
    }
  }

  const version = detectVersionTag(rawLog);
  const summary =
    dbPatches.length > 0 || metaUpdates.length > 0
      ? `Parsed ${dbPatches.length} DB stat/requirement update(s) and ${metaUpdates.length} rolling Meta Standard update(s) for ${version}.`
      : `No structured balance changes detected in patch log (${version}).`;

  return {
    id: `prop-${crypto.randomBytes(4).toString("hex")}`,
    version,
    source,
    receivedAt: new Date().toISOString(),
    rawLog,
    summary,
    dbPatches,
    metaUpdates,
    ambiguousWarnings,
  };
}

/**
 * Structured LLM Patch Parser with automatic deterministic emoji fallback.
 * When AI_API_KEY is configured and MOCK_AI !== "true", queries the LLM for nuanced meta summaries,
 * then merges with deterministic requirement verification so DB patches never hallucinate unknown IDs.
 */
export async function parsePatchLog(
  rawLog: string,
  source: PatchProposal["source"] = "discord_webhook",
  db: GameDatabase = SEED_GAME_DB
): Promise<PatchProposal> {
  const deterministic = parsePatchLogDeterministic(rawLog, source, db);

  const apiKey = process.env.AI_API_KEY;
  const mockFlag = process.env.MOCK_AI === "true" || !apiKey || process.env.AI_PROVIDER === "mock";
  if (mockFlag) {
    return deterministic;
  }

  try {
    const baseUrl = (process.env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
    const model = process.env.AI_MODEL || "gpt-4o-mini";
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "Parse Deepwoken patch notes (⏫ buff, ⏬ nerf, ⚖️ rework, 💡 new, 🩹 bugfix). Return JSON { summary: string, ambiguousWarnings: string[] }.",
          },
          { role: "user", content: rawLog },
        ],
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const parsed = JSON.parse(data.choices?.[0]?.message?.content || "{}") as {
        summary?: string;
        ambiguousWarnings?: string[];
      };
      if (parsed.summary) deterministic.summary = parsed.summary;
      if (Array.isArray(parsed.ambiguousWarnings)) {
        deterministic.ambiguousWarnings = Array.from(
          new Set([...deterministic.ambiguousWarnings, ...parsed.ambiguousWarnings])
        );
      }
    }
  } catch {
    // Graceful fallback to deterministic parse
  }

  return deterministic;
}
