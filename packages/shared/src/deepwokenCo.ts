import {
  ATTUNEMENT_STATS,
  AttunementStatKey,
  BuildFocus,
  BuildInput,
  DEFAULT_TRAITS,
  GameDatabase,
  PartialStatMap,
  StatKey,
  Traits,
  VerifiedMetaBuild,
} from "./types";
import { solveBuild } from "./solver";

const API_STAT_MAP: Record<string, StatKey> = {
  Strength: "STR",
  Fortitude: "FTD",
  Agility: "AGL",
  Intelligence: "INT",
  Willpower: "WIL",
  Charisma: "CHA",
  "Heavy Wep.": "HVY",
  "Medium Wep.": "MED",
  "Light Wep.": "LHT",
  Flamecharm: "FLM",
  Frostdraw: "FRS",
  Thundercall: "THD",
  Galebreathe: "GAL",
  Shadowcast: "SDW",
  Ironsing: "IRN",
  Bloodrend: "BLD",
  STR: "STR",
  FTD: "FTD",
  AGL: "AGL",
  INT: "INT",
  WIL: "WIL",
  CHA: "CHA",
  HVY: "HVY",
  MED: "MED",
  LHT: "LHT",
  FLM: "FLM",
  FRS: "FRS",
  THD: "THD",
  GAL: "GAL",
  SDW: "SDW",
  IRN: "IRN",
  BLD: "BLD",
};

function mapStatBlock(block?: Record<string, unknown>): PartialStatMap {
  const out: PartialStatMap = {};
  if (!block || typeof block !== "object") return out;
  for (const [k, v] of Object.entries(block)) {
    const mapped = API_STAT_MAP[k] ?? API_STAT_MAP[k.trim()];
    const num = Number(v);
    if (mapped && Number.isFinite(num) && num > 0) {
      out[mapped] = Math.min(100, Math.trunc(num));
    }
  }
  return out;
}

function matchByNameOrId<T extends { id: string; name: string }>(
  list: T[],
  raw: unknown,
  fallbackId: string
): T {
  const s = typeof raw === "string" ? raw.toLowerCase().trim() : "";
  if (s) {
    const exact = list.find((i) => i.id.toLowerCase() === s || i.name.toLowerCase() === s);
    if (exact) return exact;
    const partial = list.find(
      (i) => i.name.toLowerCase().includes(s) || s.includes(i.name.toLowerCase())
    );
    if (partial) return partial;
  }
  return list.find((i) => i.id === fallbackId) ?? list[0];
}

/**
 * Normalizes a raw `https://api.deepwoken.co/build?id=<ID>` JSON payload into our deterministic BuildInput.
 * Handles both pre-shrine + post-shrine splits and flat non-shrine builds cleanly.
 */
export function normalizeDeepwokenCoApiPayload(
  raw: Record<string, unknown>,
  db: GameDatabase,
  hintFocus: BuildFocus = "PvP"
): BuildInput {
  const statsObj = (raw.stats ?? {}) as Record<string, unknown>;
  const contentObj = (raw.content ?? raw) as Record<string, unknown>;

  const title =
    (typeof statsObj.buildName === "string" && statsObj.buildName.trim()) ||
    (typeof raw.name === "string" && raw.name.trim()) ||
    "Imported deepwoken.co Build";

  const race = matchByNameOrId(db.races, statsObj.meta ? (statsObj.meta as Record<string, unknown>).Race : raw.race, "adret");
  const origin = matchByNameOrId(db.origins, statsObj.meta ? (statsObj.meta as Record<string, unknown>).Origin : raw.origin, "lone-warrior");
  const oath = matchByNameOrId(db.oaths, statsObj.meta ? (statsObj.meta as Record<string, unknown>).Oath : raw.oath, "oathless");
  const murmur = matchByNameOrId(db.murmurs, statsObj.meta ? (statsObj.meta as Record<string, unknown>).Murmur : raw.murmur, "ardour");
  const bell = matchByNameOrId(db.bells, statsObj.meta ? (statsObj.meta as Record<string, unknown>).Bell : raw.bell, "run-it-back");
  const weapon = matchByNameOrId(
    db.weapons,
    (raw.weapon as string) ?? (statsObj.meta as Record<string, unknown>)?.Weapon,
    "alloyed-katana"
  );
  const outfitList = db.outfits ?? [];
  const outfit = outfitList.length > 0
    ? matchByNameOrId(outfitList, (statsObj.meta as Record<string, unknown>)?.Outfit ?? raw.outfit, outfitList[0].id)
    : undefined;

  // Attributes from deepwoken.co API (`attributes.base`, `attributes.weapon`, `attributes.attunement`, plus `preShrine`)
  const attrs = (raw.attributes ?? {}) as Record<string, Record<string, unknown>>;
  const flatPostTotals: PartialStatMap = {
    ...mapStatBlock(attrs.base),
    ...mapStatBlock(attrs.weapon),
    ...mapStatBlock(attrs.attunement),
    ...mapStatBlock(raw.postShrineStats as Record<string, unknown> | undefined),
  };

  const rawPre = (raw.preShrine ?? raw.preShrineStats) as Record<string, Record<string, unknown>> | undefined;
  const flatPreTotals: PartialStatMap = rawPre
    ? {
        ...mapStatBlock((rawPre.base as Record<string, unknown>) ?? (rawPre as unknown as Record<string, unknown>)),
        ...mapStatBlock(rawPre.weapon),
        ...mapStatBlock(rawPre.attunement),
      }
    : {};

  const hasPreShrine = Object.values(flatPreTotals).some((v) => (v ?? 0) > 0);
  const baseStats = race.innateStats;

  const preShrineInvested: PartialStatMap = {};
  const postShrineInvested: PartialStatMap = {};

  if (hasPreShrine) {
    for (const [k, v] of Object.entries(flatPreTotals) as [StatKey, number][]) {
      const inv = Math.max(0, v - (baseStats[k] ?? 0));
      if (inv > 0) preShrineInvested[k] = inv;
    }
    // Simulate shrine to derive exact postShrineInvested deltas from target final stats
    const probe: BuildInput = {
      title,
      focus: hintFocus,
      raceId: race.id,
      originId: origin.id,
      weaponId: weapon.id,
      oathId: oath.id,
      attunements: [],
      murmurId: murmur.id,
      bellId: bell.id,
      enchantId: "grim",
      outfitId: outfit?.id,
      useShrineOfOrder: true,
      preShrineInvested,
      postShrineInvested: {},
      preShrineTalentIds: [],
      postShrineTalentIds: [],
      mantraIds: [],
    };
    const sim = solveBuild(probe, db);
    for (const [k, target] of Object.entries(flatPostTotals) as [StatKey, number][]) {
      const add = Math.max(0, target - sim.afterShrineStats[k]);
      if (add > 0) postShrineInvested[k] = add;
    }
  } else {
    for (const [k, v] of Object.entries(flatPostTotals) as [StatKey, number][]) {
      const inv = Math.max(0, v - (baseStats[k] ?? 0));
      if (inv > 0) preShrineInvested[k] = inv;
    }
  }

  const attunements: AttunementStatKey[] = ATTUNEMENT_STATS.filter(
    (a) => (flatPostTotals[a] ?? 0) > 0 || (flatPreTotals[a] ?? 0) > 0
  );

  // Map talents & mantras by name matching against our structured DB
  const rawTalents = Array.isArray(contentObj.talents)
    ? (contentObj.talents as string[])
    : Array.isArray(raw.talents)
    ? (raw.talents as string[])
    : [];
  const rawPreTalents = Array.isArray(contentObj.preShrineTalents)
    ? (contentObj.preShrineTalents as string[])
    : [];

  const matchedPreTalents: string[] = [];
  const matchedPostTalents: string[] = [];

  for (const name of rawPreTalents) {
    const found = db.talents.find((t) => t.name.toLowerCase() === String(name).toLowerCase());
    if (found && !matchedPreTalents.includes(found.id)) matchedPreTalents.push(found.id);
  }
  for (const name of rawTalents) {
    const found = db.talents.find((t) => t.name.toLowerCase() === String(name).toLowerCase());
    if (found && !matchedPreTalents.includes(found.id) && !matchedPostTalents.includes(found.id)) {
      matchedPostTalents.push(found.id);
    }
  }

  const rawMantras = Array.isArray(contentObj.mantras)
    ? (contentObj.mantras as string[])
    : Array.isArray(raw.mantras)
    ? (raw.mantras as string[])
    : [];
  const matchedMantras: string[] = [];
  for (const name of rawMantras) {
    const found = db.mantras.find((m) => m.name.toLowerCase() === String(name).toLowerCase());
    if (found && !matchedMantras.includes(found.id)) matchedMantras.push(found.id);
  }

  // Traits
  const rawTraits = (statsObj.traits ?? raw.traits ?? {}) as Record<string, unknown>;
  const traits: Traits = {
    vitality: Number(rawTraits.Vitality ?? rawTraits.vitality ?? DEFAULT_TRAITS.vitality),
    erudition: Number(rawTraits.Erudition ?? rawTraits.erudition ?? DEFAULT_TRAITS.erudition),
    proficiency: Number(rawTraits.Proficiency ?? rawTraits.proficiency ?? DEFAULT_TRAITS.proficiency),
    songchant: Number(rawTraits.Songchant ?? rawTraits.songchant ?? DEFAULT_TRAITS.songchant),
  };

  return {
    title,
    focus: hintFocus,
    raceId: race.id,
    originId: origin.id,
    weaponId: weapon.id,
    oathId: oath.id,
    oathTakenPreShrine: false,
    attunements: oath.forbiddenAttunements ? [] : attunements,
    murmurId: murmur.id,
    bellId: bell.id,
    enchantId: hintFocus === "PvE" ? "astral" : "grim",
    outfitId: outfit?.id,
    boonIds: ["steadfast", "autodidact"],
    flawIds: ["simple", "vegetarian"],
    traits,
    useShrineOfOrder: hasPreShrine,
    preShrineInvested,
    postShrineInvested,
    shrineOfMasteryAdjustments: {},
    preShrineTalentIds: matchedPreTalents,
    postShrineTalentIds: matchedPostTalents,
    mantraIds: oath.forbiddenAttunements ? [] : matchedMantras,
  };
}

/**
 * Converts a validated BuildInput + SolverResult into a VerifiedMetaBuild record.
 */
export function buildInputToVerifiedMetaBuild(params: {
  buildId: string;
  build: BuildInput;
  db: GameDatabase;
  source: VerifiedMetaBuild["source"];
  creatorOrServer: string;
  sourceUrl?: string;
  publishedAt?: string;
  trustWeight?: number;
  tags?: string[];
  notes?: string;
}): VerifiedMetaBuild | null {
  const solved = solveBuild(params.build, params.db);
  // Require invested Power 20 builds (or >= 300 points invested) so half-baked WIP drafts are rejected
  if (solved.finalPower < 20 || solved.pointsUsed > 330) {
    return null;
  }

  const publishedAt = params.publishedAt ?? new Date().toISOString();
  const ageDays = (Date.now() - new Date(publishedAt).getTime()) / (1000 * 60 * 60 * 24);

  return {
    buildId: params.buildId,
    title: params.build.title,
    source: params.source,
    creatorOrServer: params.creatorOrServer,
    sourceUrl: params.sourceUrl,
    builderUrl: `https://deepwoken.co/builder?id=${params.buildId}`,
    publishedAt,
    ingestedAt: new Date().toISOString(),
    stale: ageDays > 30,
    trustWeight: params.trustWeight ?? (params.source === "reddit" ? 0.7 : 1.3),
    category: params.build.focus,
    tags: params.tags ?? [],
    raceId: params.build.raceId,
    originId: params.build.originId,
    oath: params.build.oathId,
    weapon: params.build.weaponId,
    attunements: params.build.attunements,
    murmurId: params.build.murmurId,
    bellId: params.build.bellId,
    enchantId: params.build.enchantId,
    outfitId: params.build.outfitId,
    useShrineOfOrder: params.build.useShrineOfOrder,
    preShrineStats: solved.preShrineStats,
    postShrineStats: solved.postShrineStats,
    preShrineInvested: params.build.preShrineInvested,
    postShrineInvested: params.build.postShrineInvested,
    preShrineTalents: params.build.preShrineTalentIds,
    postShrineTalents: params.build.postShrineTalentIds,
    talents: Array.from(new Set([...params.build.preShrineTalentIds, ...params.build.postShrineTalentIds])),
    mantras: params.build.mantraIds,
    traits: params.build.traits ?? DEFAULT_TRAITS,
    boonIds: params.build.boonIds ?? [],
    flawIds: params.build.flawIds ?? [],
    pointsUsed: solved.pointsUsed,
    powerAtShrine: solved.powerAtShrine,
    notes: params.notes,
  };
}
