import {
  ALL_STATS,
  AiBuildBlueprint,
  GameDatabase,
  STAT_LABELS,
  TrainingJsonlRecord,
  VerifiedMetaBuild,
  compileBlueprintToBuildInput,
  solveBuild,
} from "@deepwoken/shared";

const SYSTEM_PROMPT =
  "You are the Deepwoken Build Strategist trained on verified 30-day Power 20 meta builds. " +
  "Rules: never waste points on dead stats, enforce valid Shrine of Order logic (Power 8+, 25-pt Core/Weapon drop cap, uncapped Attunement drop, no Oath pre-shrine), " +
  "prioritize S-Tier meta talents over filler cards, and output strictly valid JSON build blueprints.";

function summarizeStatSplit(stats: Record<string, number>): string {
  return ALL_STATS.filter((k) => (stats[k] ?? 0) >= 20)
    .map((k) => `${stats[k]} ${k}`)
    .join(", ");
}

/**
 * Converts a VerifiedMetaBuild into a structured chat-completion fine-tuning record
 * whose assistant JSON blueprint is verified through solver.ts.
 */
export function buildToTrainingRecord(
  metaBuild: VerifiedMetaBuild,
  db: GameDatabase
): TrainingJsonlRecord | null {
  const weapon = db.weapons.find((w) => w.id === metaBuild.weapon);
  const oath = db.oaths.find((o) => o.id === metaBuild.oath);
  const attNames = metaBuild.attunements.map((a) => STAT_LABELS[a]);

  const blueprint: AiBuildBlueprint = {
    title: metaBuild.title,
    focus: metaBuild.category,
    raceId: metaBuild.raceId,
    originId: metaBuild.originId,
    weaponId: metaBuild.weapon,
    oathId: metaBuild.oath,
    attunements: metaBuild.attunements,
    murmurId: metaBuild.murmurId,
    bellId: metaBuild.bellId,
    enchantId: metaBuild.enchantId,
    outfitId: metaBuild.outfitId,
    boonIds: metaBuild.boonIds ?? ["steadfast", "autodidact"],
    flawIds: metaBuild.flawIds ?? ["simple", "vegetarian"],
    traits: metaBuild.traits,
    useShrineOfOrder: metaBuild.useShrineOfOrder,
    preShrineTalentIds: metaBuild.preShrineTalents,
    postShrineTalentIds: metaBuild.postShrineTalents,
    preShrineTargetStats: Object.fromEntries(
      ALL_STATS.filter((k) => (metaBuild.preShrineInvested[k] ?? 0) > 0).map((k) => [k, metaBuild.preShrineStats[k]])
    ),
    postShrineTargetStats: Object.fromEntries(
      ALL_STATS.filter((k) => (metaBuild.postShrineStats[k] ?? 0) > 0).map((k) => [k, metaBuild.postShrineStats[k]])
    ),
    mantraIds: metaBuild.mantras,
    synergyNotes: [
      metaBuild.notes || `${metaBuild.category} meta archetype sourced from ${metaBuild.creatorOrServer}.`,
      `Pre-Shrine core: ${summarizeStatSplit(metaBuild.preShrineStats)}.`,
      `Post-Shrine final: ${summarizeStatSplit(metaBuild.postShrineStats)} (${metaBuild.pointsUsed}/330 pts).`,
    ],
    reasoning:
      `Power 20 ${metaBuild.category} ${oath?.name ?? metaBuild.oath} build wielding ${weapon?.name ?? metaBuild.weapon}` +
      `${attNames.length ? ` with ${attNames.join(" / ")}` : " (Attunementless)"}. ` +
      (metaBuild.useShrineOfOrder
        ? `Takes non-scaling utility talents pre-shrine at Power ${metaBuild.powerAtShrine} (${summarizeStatSplit(metaBuild.preShrineStats)}), activates Shrine of Order, then finishes ${summarizeStatSplit(metaBuild.postShrineStats)}.`
        : `Invests linearly into ${summarizeStatSplit(metaBuild.postShrineStats)}.`),
    wikiCitations: [],
  };

  // Validate exact verified build through solver.ts so zero illegal records enter training data!
  const solved = solveBuild(
    {
      title: metaBuild.title,
      focus: metaBuild.category,
      raceId: metaBuild.raceId,
      originId: metaBuild.originId,
      weaponId: metaBuild.weapon,
      oathId: metaBuild.oath,
      attunements: metaBuild.attunements,
      murmurId: metaBuild.murmurId,
      bellId: metaBuild.bellId,
      enchantId: metaBuild.enchantId,
      outfitId: metaBuild.outfitId,
      boonIds: metaBuild.boonIds,
      flawIds: metaBuild.flawIds,
      traits: metaBuild.traits,
      useShrineOfOrder: metaBuild.useShrineOfOrder,
      preShrineInvested: metaBuild.preShrineInvested,
      postShrineInvested: metaBuild.postShrineInvested,
      preShrineTalentIds: metaBuild.preShrineTalents,
      postShrineTalentIds: metaBuild.postShrineTalents,
      mantraIds: metaBuild.mantras,
    },
    db
  );
  if (!solved.valid) {
    return null;
  }

  const tagPhrase = metaBuild.tags.length > 0 ? ` (${metaBuild.tags.join(", ")})` : "";
  const userPrompt =
    `Create an optimal Power 20 ${metaBuild.category} Deepwoken build${tagPhrase} using ` +
    `${weapon?.name ?? metaBuild.weapon} with ${oath?.name ?? metaBuild.oath}` +
    `${attNames.length ? ` and ${attNames.join(" + ")}` : " (Attunementless)"}. ` +
    `Include exact Pre-Shrine and Post-Shrine targets, core talents, and mantras.`;

  return {
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userPrompt },
      { role: "assistant", content: JSON.stringify(blueprint) },
    ],
    metadata: {
      buildId: metaBuild.buildId,
      source: metaBuild.source,
      creatorOrServer: metaBuild.creatorOrServer,
      category: metaBuild.category,
    },
  };
}

/**
 * Generates train/val split JSONL strings from active verified meta builds.
 */
export function buildTrainingJsonlDataset(
  builds: VerifiedMetaBuild[],
  db: GameDatabase,
  options?: { includeStale?: boolean; valRatio?: number }
): {
  trainRecords: TrainingJsonlRecord[];
  valRecords: TrainingJsonlRecord[];
  trainJsonl: string;
  valJsonl: string;
  skippedCount: number;
} {
  const includeStale = options?.includeStale ?? false;
  const valRatio = options?.valRatio ?? 0.2;

  const eligible = builds.filter((b) => includeStale || !b.stale);
  const validRecords: TrainingJsonlRecord[] = [];
  let skippedCount = 0;

  for (const b of eligible) {
    const rec = buildToTrainingRecord(b, db);
    if (rec) validRecords.push(rec);
    else skippedCount++;
  }

  const valCount = validRecords.length >= 5 ? Math.max(1, Math.round(validRecords.length * valRatio)) : 0;
  const valRecords = validRecords.slice(0, valCount);
  const trainRecords = validRecords.slice(valCount);

  return {
    trainRecords,
    valRecords,
    trainJsonl: trainRecords.map((r) => JSON.stringify({ messages: r.messages })).join("\n"),
    valJsonl: valRecords.map((r) => JSON.stringify({ messages: r.messages })).join("\n"),
    skippedCount,
  };
}
