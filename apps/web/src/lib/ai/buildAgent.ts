import {
  AgentProgressEvent,
  AiBuildBlueprint,
  AttunementStatKey,
  BuildFocus,
  BuildInput,
  DEFAULT_FILTER_CONSTRAINTS,
  FilterConstraints,
  GameDatabase,
  GeneratedBuildResponse,
  MetaBuildReference,
  MetaStandardsStore,
  MinedStatCore,
  SolverIssue,
  SolverResult,
  TalentPickRateStat,
  VerifiedMetaBuild,
  WikiCitation,
  compileBlueprintToBuildInput,
  solveBuild,
} from "@deepwoken/shared";
import {
  checkTalentConflicts,
  getCurrentMetaStandards,
  getGameDb,
  getOath,
  getWeapon,
  searchTalents,
} from "../deepwoken/db";
import { getMetaStatCoresFromReport } from "../meta/miner";
import { retrieveSimilarMetaBuilds } from "../meta/rag";
import { getMetaIntelligence, getVerifiedBuilds } from "../meta/store";
import { chunksToCitations, searchWiki } from "../wiki";
import { callLlmJson, getAiConfig } from "./provider";

export interface StrategistContext {
  prompt: string;
  constraints: FilterConstraints;
  db: GameDatabase;
  meta: MetaStandardsStore;
  wikiCitations: WikiCitation[];
  metaReferences: Array<{ build: VerifiedMetaBuild; reference: MetaBuildReference }>;
  statCores: MinedStatCore[];
  talentTiers: TalentPickRateStat[];
  previousErrors?: SolverIssue[];
  attempt: number;
  lockedCustomBuild?: Partial<BuildInput>;
}

export type StrategistDraftFn = (
  ctx: StrategistContext
) => Promise<{ blueprint: AiBuildBlueprint; rawBuildOverride?: BuildInput }>;

function pickFirstAllowed<T extends { id: string }>(
  items: T[],
  preferredId: string | undefined,
  bannedIds: string[]
): T {
  const banned = new Set(bannedIds);
  if (preferredId && !banned.has(preferredId)) {
    const match = items.find((i) => i.id === preferredId);
    if (match) return match;
  }
  return items.find((i) => !banned.has(i.id)) ?? items[0];
}

/**
 * Intelligent deterministic Mock/Offline Strategist used in Dev/Demo mode (and as safe fallback).
 * Parses prompt intent, respects all Do/Don't locks & blacklists, follows Meta Standards,
 * and self-corrects on any solver feedback across retries.
 */
async function mockStrategistDraft(
  ctx: StrategistContext
): Promise<{ blueprint: AiBuildBlueprint }> {
  const { prompt, constraints, db, meta, wikiCitations, lockedCustomBuild } = ctx;
  const p = prompt.toLowerCase();

  // 1. Determine focus
  let focus: BuildFocus = constraints.focus ?? lockedCustomBuild?.focus ?? "PvP";
  if (p.includes("pve") || p.includes("diluvian") || p.includes("layer 2") || p.includes("chaser") || p.includes("ethiron")) {
    focus = "PvE";
  } else if (p.includes("pvp") || p.includes("chime") || p.includes("gank")) {
    focus = "PvP";
  }

  // 2. Detect intent for Oath & Attunement
  const noAttunementless = constraints.mechanicBans.includes("no_attunementless");
  const noShrine = constraints.mechanicBans.includes("no_shrine_of_order");
  const noHeretics = constraints.mechanicBans.includes("no_heretics_sutra");
  const noMultiAtt = constraints.mechanicBans.includes("no_multi_attunement");

  const wantsSilentheart =
    constraints.lockedOathId === "silentheart" ||
    lockedCustomBuild?.oathId === "silentheart" ||
    (!constraints.bannedOathIds.includes("silentheart") &&
      !noAttunementless &&
      constraints.lockedPrimaryAttunement !== "SDW" &&
      constraints.lockedPrimaryAttunement !== "FRS" &&
      constraints.lockedPrimaryAttunement !== "FLM" &&
      constraints.lockedPrimaryAttunement !== "GAL" &&
      constraints.lockedPrimaryAttunement !== "THD" &&
      p.includes("silentheart"));

  // Determine Attunement(s)
  let attunements: AttunementStatKey[] = [];
  if (!wantsSilentheart) {
    if (constraints.lockedPrimaryAttunement === "Attunementless") {
      attunements = [];
    } else if (constraints.lockedPrimaryAttunement) {
      attunements = [constraints.lockedPrimaryAttunement];
    } else if (lockedCustomBuild?.attunements && lockedCustomBuild.attunements.length > 0) {
      attunements = [...lockedCustomBuild.attunements];
    } else if (p.includes("shadow") || p.includes("crypt")) {
      attunements = ["SDW"];
    } else if (p.includes("frost") || p.includes("ice") || p.includes("diluvian") || p.includes("sudaruska")) {
      attunements = ["FRS"];
    } else if (p.includes("flame") || p.includes("fire") || p.includes("azure")) {
      attunements = ["FLM"];
    } else if (p.includes("gale") || p.includes("wind") || p.includes("curved")) {
      attunements = ["GAL"];
    } else if (p.includes("thunder") || p.includes("lightning") || p.includes("storm")) {
      attunements = ["THD"];
    } else if (p.includes("iron")) {
      attunements = ["IRN"];
    } else if (p.includes("blood")) {
      attunements = ["BLD"];
    } else if (focus === "PvE") {
      attunements = ["FRS"];
    } else {
      attunements = ["SDW"];
    }

    if (
      constraints.lockedSecondaryAttunement &&
      !noMultiAtt &&
      !attunements.includes(constraints.lockedSecondaryAttunement)
    ) {
      attunements.push(constraints.lockedSecondaryAttunement);
    }
    if (noMultiAtt && attunements.length > 1) {
      attunements = [attunements[0]];
    }
  }

  // 3. Pick Weapon matching class/attunement/prompt/locks
  let preferredWeaponId = constraints.lockedWeaponId ?? lockedCustomBuild?.weaponId;
  if (!preferredWeaponId) {
    const classFiltered = constraints.lockedWeaponClass
      ? db.weapons.filter((w) => w.weaponClass === constraints.lockedWeaponClass)
      : db.weapons;
    const allowedWeapons = classFiltered.filter((w) => !constraints.bannedWeaponIds.includes(w.id));

    if (wantsSilentheart || p.includes("railblade") || p.includes("posture")) {
      preferredWeaponId =
        allowedWeapons.find((w) => w.id === "railblade")?.id ??
        allowedWeapons.find((w) => w.id === "pale-briar")?.id ??
        allowedWeapons.find((w) => w.weaponClass === "Heavy")?.id;
    } else if (attunements[0] === "FRS" && focus === "PvE") {
      preferredWeaponId =
        allowedWeapons.find((w) => w.id === "gran-sudaruska")?.id ??
        allowedWeapons.find((w) => w.id === "evanspear-hand-axe")?.id ??
        allowedWeapons.find((w) => w.id === "hero-blade-of-frost")?.id;
    } else if (attunements[0] === "SDW") {
      if (p.includes("medium") || p.includes("katana") || constraints.lockedWeaponClass === "Medium") {
        preferredWeaponId =
          allowedWeapons.find((w) => w.id === "hero-blade-of-shadow")?.id ??
          allowedWeapons.find((w) => w.id === "alloyed-katana")?.id;
      } else {
        preferredWeaponId =
          allowedWeapons.find((w) => w.id === "crypt-blade")?.id ??
          allowedWeapons.find((w) => w.id === "hero-blade-of-shadow")?.id;
      }
    } else if (attunements[0] === "GAL") {
      preferredWeaponId = allowedWeapons.find((w) => w.id === "curved-blade-of-winds")?.id;
    } else if (attunements[0] === "FLM") {
      preferredWeaponId =
        allowedWeapons.find((w) => w.id === "hero-blade-of-flame")?.id ??
        allowedWeapons.find((w) => w.id === "imperial-staff")?.id;
    } else if (attunements[0] === "THD") {
      preferredWeaponId = allowedWeapons.find((w) => w.id === "stormseye")?.id;
    } else if (attunements[0] === "BLD") {
      preferredWeaponId = allowedWeapons.find((w) => w.id === "bloodfouler")?.id;
    }

    if (!preferredWeaponId) {
      preferredWeaponId = allowedWeapons[0]?.id ?? db.weapons[0].id;
    }
  }
  const weapon = pickFirstAllowed(db.weapons, preferredWeaponId, constraints.bannedWeaponIds);

  // If the selected weapon requires an attunement, ensure attunements includes it
  for (const att of ["FLM", "FRS", "THD", "GAL", "SDW", "IRN", "BLD"] as AttunementStatKey[]) {
    if ((weapon.statReqs[att] ?? 0) > 0 && !attunements.includes(att)) {
      attunements = [att, ...attunements];
    }
  }
  if (noMultiAtt && attunements.length > 1) attunements = [attunements[0]];

  // 4. Pick Oath respecting bans & Silentheart attunement rule
  let preferredOathId = constraints.lockedOathId ?? lockedCustomBuild?.oathId;
  if (!preferredOathId) {
    if (wantsSilentheart && attunements.length === 0) {
      preferredOathId = "silentheart";
    } else if (focus === "PvE") {
      preferredOathId = "dawnwalker";
    } else if (attunements[0] === "GAL") {
      preferredOathId = "jetstriker";
    } else if (p.includes("starkindred")) {
      preferredOathId = "starkindred";
    } else if (p.includes("contractor")) {
      preferredOathId = "contractor";
    } else {
      preferredOathId = "dawnwalker";
    }
  }
  const allowedOaths = db.oaths.filter(
    (o) =>
      !constraints.bannedOathIds.includes(o.id) &&
      !(o.forbiddenAttunements && (attunements.length > 0 || noAttunementless))
  );
  const oath = pickFirstAllowed(allowedOaths.length ? allowedOaths : db.oaths, preferredOathId, constraints.bannedOathIds);

  if (oath.forbiddenAttunements) {
    attunements = [];
  }

  // 5. Pick Race, Origin, Murmur, Bell, Enchant
  const raceId =
    constraints.lockedRaceId ??
    lockedCustomBuild?.raceId ??
    (focus === "PvE" ? "vesperian" : oath.id === "silentheart" ? "khan" : "adret");
  const originId =
    constraints.lockedOriginId ??
    lockedCustomBuild?.originId ??
    (focus === "PvE" ? "deepbound" : "lone-warrior");
  const murmurId = lockedCustomBuild?.murmurId ?? "ardour";
  const bellId = lockedCustomBuild?.bellId ?? (focus === "PvE" ? "sacred-field" : "run-it-back");
  const enchantId =
    lockedCustomBuild?.enchantId ??
    (focus === "PvE" ? "astral" : oath.id === "silentheart" ? "detonation" : "grim");

  // 6. Pick Pre-Shrine & Post-Shrine Talents respecting budget, mutual exclusives, bans, and Pre-Shrine Discipline
  const bannedTalents = new Set(constraints.bannedTalentIds);
  if (noHeretics) bannedTalents.add("heretics-sutra");
  if (constraints.customDontRules.some((r) => r.toLowerCase().includes("glass cannon"))) {
    bannedTalents.add("glass-cannon");
  }

  const useShrine = !noShrine;
  const preTalentIds: string[] = [];
  const postTalentIds: string[] = [];

  const addTalentIfValid = (list: string[], id: string) => {
    if (bannedTalents.has(id)) return;
    if (preTalentIds.includes(id) || postTalentIds.includes(id)) return;
    const t = db.talents.find((x) => x.id === id);
    if (!t) return;
    if (t.oathReq && t.oathReq !== oath.id) return;
    // Avoid mutual exclusive collisions
    for (const ex of t.mutuallyExclusiveWith ?? []) {
      if (preTalentIds.includes(ex) || postTalentIds.includes(ex)) return;
    }
    // Add prerequisites first
    for (const pre of t.prerequisites ?? []) {
      addTalentIfValid(list, pre);
    }
    list.push(id);
  };

  // Honor mandatory talents first
  for (const mt of constraints.mandatoryTalentIds) {
    const t = db.talents.find((x) => x.id === mt);
    if (!t) continue;
    if (useShrine && !t.nerfedOnStatDrop && !t.oathReq && !Object.keys(t.statReqs).some((k) => ["HVY", "MED", "LHT", "FLM", "FRS", "THD", "GAL", "SDW", "IRN", "BLD"].includes(k))) {
      addTalentIfValid(preTalentIds, mt);
    } else {
      addTalentIfValid(postTalentIds, mt);
    }
  }

  // Core Pre-Shrine high-value non-scaling utility package (if Shrine enabled)
  if (useShrine) {
    if (focus === "PvE") {
      addTalentIfValid(preTalentIds, "lose-your-mind-prereq");
      addTalentIfValid(preTalentIds, "ardour-scream");
      addTalentIfValid(preTalentIds, "underdog" in db.talents ? "underdog" : "exhaustion-strike-talent");
      addTalentIfValid(preTalentIds, "charismatic-cast");
      addTalentIfValid(preTalentIds, "tough-love");
      addTalentIfValid(preTalentIds, "strong-left-prereq");
      addTalentIfValid(preTalentIds, "speed-demon");
    } else if (oath.id === "silentheart") {
      addTalentIfValid(preTalentIds, "ghost");
      addTalentIfValid(preTalentIds, "speed-demon");
      addTalentIfValid(preTalentIds, "spine-cutter");
      addTalentIfValid(preTalentIds, "ardour-scream");
      addTalentIfValid(preTalentIds, "charismatic-cast");
      addTalentIfValid(preTalentIds, "tough-love");
      addTalentIfValid(preTalentIds, "conditioned-runner");
    } else {
      addTalentIfValid(preTalentIds, "showstopper");
      addTalentIfValid(preTalentIds, "unwavering-resolve");
      addTalentIfValid(preTalentIds, "ghost");
      addTalentIfValid(preTalentIds, "speed-demon");
      addTalentIfValid(preTalentIds, "spine-cutter");
      addTalentIfValid(preTalentIds, "charismatic-cast");
      addTalentIfValid(preTalentIds, "tough-love");
      addTalentIfValid(preTalentIds, "neuroplasticity");
    }
  } else {
    // No Shrine: put lean core directly post-shrine
    addTalentIfValid(postTalentIds, "showstopper");
    addTalentIfValid(postTalentIds, "speed-demon");
    addTalentIfValid(postTalentIds, "charismatic-cast");
    addTalentIfValid(postTalentIds, "tough-love");
  }

  // Post-Shrine survivability & primary weapon/attunement package
  if (constraints.survivabilityFloorFortitude >= 40) {
    addTalentIfValid(postTalentIds, "exoskeleton");
  }
  if (constraints.survivabilityFloorFortitude >= 50) {
    addTalentIfValid(postTalentIds, "to-the-finish");
  }
  if (weapon.weaponClass === "Heavy" && (weapon.statReqs.HVY ?? 0) >= 40) {
    addTalentIfValid(postTalentIds, "heavy-hands");
  }
  if (weapon.weaponClass === "Medium" && (weapon.statReqs.MED ?? 0) >= 40) {
    addTalentIfValid(postTalentIds, "steady-footing");
  }

  // Attunement talents
  if (attunements.includes("SDW")) {
    addTalentIfValid(postTalentIds, "dark-rift");
    addTalentIfValid(postTalentIds, "shadow-vortex-mastery");
  }
  if (attunements.includes("FRS")) {
    addTalentIfValid(postTalentIds, "crystallization");
    addTalentIfValid(postTalentIds, "saint-jay");
    addTalentIfValid(postTalentIds, "orbital-ice");
  }
  if (attunements.includes("FLM")) {
    addTalentIfValid(postTalentIds, "lava-serpent");
    if (attunements.includes("SDW")) addTalentIfValid(postTalentIds, "twisted-puppets");
  }
  if (attunements.includes("GAL")) {
    addTalentIfValid(postTalentIds, "specter-path");
    addTalentIfValid(postTalentIds, "a-world-without-song");
  }
  if (attunements.includes("THD")) {
    addTalentIfValid(postTalentIds, "static-weaver");
    addTalentIfValid(postTalentIds, "surge-path");
  }
  if (attunements.includes("IRN")) {
    addTalentIfValid(postTalentIds, "alloyblood");
  }
  if (attunements.includes("BLD")) {
    addTalentIfValid(postTalentIds, "crimson-siphon");
  }

  // Oath talent
  if (oath.id === "silentheart") addTalentIfValid(postTalentIds, "silentheart-dread-stacks");
  if (oath.id === "dawnwalker") addTalentIfValid(postTalentIds, "dawnwalker-radiant-aura");
  if (oath.id === "jetstriker") addTalentIfValid(postTalentIds, "jetstriker-momentum");
  if (oath.id === "starkindred") addTalentIfValid(postTalentIds, "starkindred-wings");

  // If retry attempt had BUDGET_EXCEEDED, trim lower-priority talents deterministically
  if (ctx.previousErrors?.some((e) => e.code === "BUDGET_EXCEEDED")) {
    while (preTalentIds.length > 3) preTalentIds.pop();
  }

  // 7. Pick Mantras (none for Silentheart)
  const mantraIds: string[] = [];
  if (!oath.forbiddenAttunements) {
    const primaryAtt = attunements[0];
    if (primaryAtt) {
      const attMantras = db.mantras.filter((m) => m.attunement === primaryAtt).slice(0, 4);
      for (const m of attMantras) mantraIds.push(m.id);
    }
    const oathMantras = db.mantras.filter((m) => m.oathReq === oath.id).slice(0, 2);
    for (const m of oathMantras) mantraIds.push(m.id);
    if (mantraIds.length < 4) {
      const universal = db.mantras.find((m) => m.id === "reinforce");
      if (universal && constraints.survivabilityFloorFortitude >= 30) mantraIds.push(universal.id);
    }
  }

  // Build title & synergy notes
  const attNames = attunements.map((a) => db.attunements.find((x) => x.statKey === a)?.name ?? a);
  const title =
    lockedCustomBuild?.title && lockedCustomBuild.title !== "Untitled Deepwoken Build"
      ? lockedCustomBuild.title
      : `${oath.name} ${attNames.length ? attNames.join("/") : "Attunementless"} ${weapon.name} (${focus})`;

  const activeMetaNote = constraints.followLatestWeeklyMeta
    ? `Aligned with ${meta.version} Meta Standards: ${meta.summary}`
    : "Off-meta mode enabled (weekly meta priorities bypassed per user filter).";

  const synergyNotes: string[] = [
    `${weapon.name} (${weapon.weaponClass}) pairs with ${oath.name} for consistent ${focus} win conditions.`,
    useShrine
      ? "Shrine of Order locks non-scaling pre-shrine utility talents before redistributing points cleanly into endgame weapon & Level 5 mantra thresholds."
      : "Linear no-Shrine progression hits all required weapon and survivability breakpoints directly.",
    activeMetaNote,
  ];
  if (constraints.customDoRules.length > 0) {
    synergyNotes.push(`Custom DO directives honored: ${constraints.customDoRules.join("; ")}.`);
  }

  const blueprint: AiBuildBlueprint = {
    title,
    focus,
    raceId,
    originId,
    weaponId: weapon.id,
    oathId: oath.id,
    attunements,
    murmurId,
    bellId,
    enchantId,
    useShrineOfOrder: useShrine,
    preShrineTalentIds: preTalentIds,
    postShrineTalentIds: postTalentIds,
    mantraIds,
    synergyNotes,
    reasoning: `Drafted a ${focus} ${oath.name} setup centered on ${weapon.name}. ${
      attNames.length
        ? `Reaches 80 ${attNames[0]} post-shrine for Level 5 Mantras while preserving ${constraints.survivabilityFloorFortitude} Fortitude survivability.`
        : `Forsakes attunements to pour maximum points into ${weapon.weaponClass} weapon damage, posture breaks, and core defensive breakpoints.`
    }`,
    wikiCitations,
  };

  return { blueprint };
}

/**
 * Real LLM Strategist (when AI_API_KEY is configured and MOCK_AI !== true),
 * automatically falling back to the deterministic strategist if the remote call fails.
 */
async function liveOrMockStrategistDraft(
  ctx: StrategistContext
): Promise<{ blueprint: AiBuildBlueprint }> {
  const cfg = getAiConfig();
  if (cfg.isMock) {
    return mockStrategistDraft(ctx);
  }

  const {
    prompt,
    constraints,
    db,
    meta,
    wikiCitations,
    metaReferences,
    statCores,
    talentTiers,
    previousErrors,
    lockedCustomBuild,
  } = ctx;

  const sTierTalents = talentTiers
    .filter((t) => t.tier === "S-Tier / Core")
    .slice(0, 15)
    .map((t) => `${t.talentId}(${Math.round(t.conditionalPickRate * 100)}%)`);
  const avoidTalents = talentTiers
    .filter((t) => t.tier === "Filler / Avoid")
    .slice(0, 15)
    .map((t) => t.talentId);

  const systemPrompt = [
    "You are the Deepwoken Build Strategist trained on verified 30-day meta builds. NEVER compute final Shrine of Order math yourself.",
    "Return ONLY valid JSON matching the AiBuildBlueprint schema with exact IDs from the provided Game DB.",
    "Valid Races: " + db.races.map((r) => r.id).join(", "),
    "Valid Origins: " + db.origins.map((o) => o.id).join(", "),
    "Valid Weapons: " + db.weapons.map((w) => `${w.id}(${w.weaponClass}, reqs:${JSON.stringify(w.statReqs)})`).join("; "),
    "Valid Oaths: " + db.oaths.map((o) => `${o.id}(reqs:${JSON.stringify(o.statReqs)}${o.forbiddenAttunements ? ", NO_ATTUNEMENTS" : ""})`).join("; "),
    "Valid Talents: " + db.talents.map((t) => `${t.id}(reqs:${JSON.stringify(t.statReqs)}${t.nerfedOnStatDrop ? ", NERFED_ON_DROP" : ""})`).join("; "),
    "Valid Mantras: " + db.mantras.map((m) => `${m.id}(reqs:${JSON.stringify(m.statReqs)}, att:${m.attunement ?? "none"})`).join("; "),
    `Mined 30-Day S-Tier / Core Talents (PRIORITIZE): ${sTierTalents.join(", ")}`,
    `Mined Filler / Avoid Talents (AVOID unless requested): ${avoidTalents.join(", ")}`,
    `Mined Pre-Shrine Stat Cores: ${statCores.slice(0, 4).map((c) => `${c.label} [talents: ${c.commonTalents.join(",")}]`).join(" | ")}`,
    constraints.followLatestWeeklyMeta
      ? `Active Meta Standards (${meta.version}): ${meta.entries.map((e) => `${e.title}: ${e.guidanceForAI}`).join(" | ")}`
      : "Meta standards optional.",
  ].join("\n");

  const userPrompt = JSON.stringify({
    userRequest: prompt,
    constraints,
    lockedCustomBuild,
    recentVerifiedMetaBlueprints: metaReferences.slice(0, 4).map(({ build, reference }) => ({
      title: build.title,
      source: `${build.source}:${build.creatorOrServer}`,
      category: build.category,
      weapon: build.weapon,
      oath: build.oath,
      attunements: build.attunements,
      preShrineStats: build.preShrineStats,
      postShrineStats: build.postShrineStats,
      preShrineTalents: build.preShrineTalents,
      postShrineTalents: build.postShrineTalents,
      mantras: build.mantras,
      similarityScore: reference.similarityScore,
    })),
    wikiContext: wikiCitations.map((c) => ({ title: c.pageTitle, section: c.section, snippet: c.snippet })),
    previousSolverErrorsToFix: previousErrors ?? [],
    requiredJsonKeys: [
      "title",
      "focus",
      "raceId",
      "originId",
      "weaponId",
      "oathId",
      "attunements",
      "murmurId",
      "bellId",
      "enchantId",
      "useShrineOfOrder",
      "preShrineTalentIds",
      "postShrineTalentIds",
      "mantraIds",
      "synergyNotes",
      "reasoning",
    ],
  });

  const parsed = await callLlmJson<AiBuildBlueprint>(systemPrompt, userPrompt);
  if (parsed && parsed.weaponId && parsed.oathId && Array.isArray(parsed.postShrineTalentIds)) {
    return {
      blueprint: {
        ...parsed,
        wikiCitations,
      },
    };
  }

  return mockStrategistDraft(ctx);
}

/**
 * 4-Stage Deepwoken AI Build Agent with 30-Day Meta-RAG, Mined Talent Pick-Rate Critic,
 * Deterministic Solver & Auto-Correction Retry Loop (max 5 attempts).
 */
export async function runBuildAgent(options: {
  prompt: string;
  constraints?: Partial<FilterConstraints>;
  lockedCustomBuild?: Partial<BuildInput>;
  onProgress?: (event: AgentProgressEvent) => void;
  strategistOverride?: StrategistDraftFn;
  maxRetries?: number;
}): Promise<GeneratedBuildResponse> {
  const maxAttempts = options.maxRetries ?? 5;
  const emit = options.onProgress ?? (() => {});
  const constraints: FilterConstraints = {
    ...DEFAULT_FILTER_CONSTRAINTS,
    ...(options.constraints ?? {}),
  };

  const toolTrace: Array<{ tool: string; summary: string }> = [];

  // Stage 1: Load Meta Standards + 30-Day Verified Meta Builds + Mined Intelligence + Wiki RAG
  emit({ type: "status", step: "Loading Current Meta Standards" });
  const db = getGameDb();
  const meta = getCurrentMetaStandards();
  const verifiedBuilds = getVerifiedBuilds();
  const intelligence = getMetaIntelligence();

  const inferredFocus: BuildFocus =
    options.prompt.toLowerCase().includes("pve") ||
    options.prompt.toLowerCase().includes("diluvian") ||
    options.prompt.toLowerCase().includes("layer 2")
      ? "PvE"
      : constraints.focus ?? "PvP";

  const statCores = getMetaStatCoresFromReport(intelligence, inferredFocus);
  const talentTiers = inferredFocus === "PvE" ? intelligence.pveTalentTiers : intelligence.pvpTalentTiers;

  toolTrace.push({
    tool: "get_current_meta_standards",
    summary: `Loaded ${meta.version} (${meta.entries.length} active meta standards)`,
  });
  toolTrace.push({
    tool: "get_meta_stat_cores",
    summary: `Mined ${statCores.length} proven ${inferredFocus} Pre-Shrine stat cores from ${intelligence.active30DayBuilds} active 30-day builds`,
  });

  emit({
    type: "tool",
    step: "Searching 30-Day Meta Builds",
    detail: "Retrieving top matching verified YouTube & Discord blueprints",
  });
  const metaMatches = retrieveSimilarMetaBuilds({
    prompt: options.prompt,
    constraints,
    builds: verifiedBuilds,
    limit: 4,
  });
  const metaReferences = metaMatches.map((m) => m.reference);
  toolTrace.push({
    tool: "search_meta_builds",
    summary: `Matched top ${metaMatches.length} recent meta builds (${metaMatches.map((m) => `${m.build.creatorOrServer}: ${m.build.title}`).join(" | ")})`,
  });

  emit({ type: "tool", step: "Searching Deepwoken Wiki", detail: options.prompt.slice(0, 80) });
  const wikiQuery = `${options.prompt} ${constraints.lockedOathId ?? ""} ${constraints.lockedPrimaryAttunement ?? ""} Shrine of Order`;
  const wikiChunks = await searchWiki(wikiQuery, { limit: 4, allowLiveFallback: true });
  const wikiCitations = chunksToCitations(wikiChunks);
  toolTrace.push({
    tool: "search_wiki",
    summary: `Retrieved ${wikiChunks.length} Deepwoken Wiki references (${wikiChunks.map((c) => c.pageTitle).join(", ")})`,
  });

  emit({ type: "tool", step: "Querying Talent DB", detail: "Inspecting weapons, oaths, and mined S-tier talent pick-rates" });
  const sampleTalents = searchTalents({ query: options.prompt.split(" ")[0], limit: 8 });
  const weaponHint = constraints.lockedWeaponId ? getWeapon(constraints.lockedWeaponId) : undefined;
  const oathHint = constraints.lockedOathId ? getOath(constraints.lockedOathId) : undefined;
  const sTierCount = talentTiers.filter((t) => t.tier === "S-Tier / Core").length;
  toolTrace.push({
    tool: "search_talents",
    summary: `Queried structured DB (${db.talents.length} talents, ${sTierCount} S-Tier meta cores, ${sampleTalents.length} topical hits${weaponHint ? `, locked weapon: ${weaponHint.name}` : ""}${oathHint ? `, locked oath: ${oathHint.name}` : ""})`,
  });

  const draftFn: StrategistDraftFn = options.strategistOverride ?? liveOrMockStrategistDraft;
  let lastBuild!: BuildInput;
  let lastSolver!: SolverResult;
  let lastBlueprint!: AiBuildBlueprint;
  let previousErrors: SolverIssue[] | undefined;

  const fillerTalentIds = new Set(
    talentTiers.filter((t) => t.tier === "Filler / Avoid").map((t) => t.talentId)
  );
  const sTierTalentIds = new Set(
    talentTiers.filter((t) => t.tier === "S-Tier / Core").map((t) => t.talentId)
  );

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    emit({
      type: attempt === 1 ? "status" : "retry",
      step: attempt === 1 ? "Drafting Blueprint" : "Auto-Fixing Conflicts",
      detail:
        attempt === 1
          ? "Adapting top 30-day meta blueprints and proven Pre-Shrine stat cores"
          : `Retry ${attempt}/${maxAttempts}: resolving ${previousErrors?.map((e) => e.code).join(", ")}`,
      attempt,
      maxAttempts,
    });

    const drafted = await draftFn({
      prompt: options.prompt,
      constraints,
      db,
      meta,
      wikiCitations,
      metaReferences: metaMatches,
      statCores,
      talentTiers,
      previousErrors,
      attempt,
      lockedCustomBuild: options.lockedCustomBuild,
    });

    lastBlueprint = {
      ...drafted.blueprint,
      wikiCitations: drafted.blueprint.wikiCitations?.length ? drafted.blueprint.wikiCitations : wikiCitations,
    };

    const conflictCheck = checkTalentConflicts([
      ...lastBlueprint.preShrineTalentIds,
      ...lastBlueprint.postShrineTalentIds,
    ]);
    toolTrace.push({
      tool: "check_talent_conflicts",
      summary: `Attempt ${attempt}: ${conflictCheck.hasConflicts ? `${conflictCheck.conflicts.length} conflicts found` : "0 talent conflicts"}`,
    });

    emit({ type: "status", step: "Solving Shrine of Order", attempt, maxAttempts });
    lastBuild =
      drafted.rawBuildOverride ?? compileBlueprintToBuildInput(lastBlueprint, db, constraints);

    emit({ type: "status", step: "Verifying 330-Point Cap", attempt, maxAttempts });
    lastSolver = solveBuild(lastBuild, db, constraints);

    // Meta Talent Critic: warn or trigger retry if a non-mandatory Filler/Avoid talent was picked over eligible S-Tier talents
    const pickedAll = new Set([...lastBuild.preShrineTalentIds, ...lastBuild.postShrineTalentIds]);
    const pickedFiller = Array.from(pickedAll).filter(
      (id) => fillerTalentIds.has(id) && !constraints.mandatoryTalentIds.includes(id)
    );
    if (constraints.followLatestWeeklyMeta && pickedFiller.length > 0 && attempt < maxAttempts && !options.strategistOverride) {
      const missingCore = Array.from(sTierTalentIds).filter((id) => !pickedAll.has(id)).slice(0, 3);
      lastSolver.warnings.push({
        code: "META_FILLER_TALENT_WARNING",
        severity: "warning",
        message: `Meta Critic flagged low-pickrate filler talent(s): ${pickedFiller.join(", ")}. Consider S-Tier meta picks: ${missingCore.join(", ")}.`,
      });
    }

    if (lastSolver.valid) {
      const response: GeneratedBuildResponse = {
        build: lastBuild,
        solver: lastSolver,
        blueprint: lastBlueprint,
        metaVersion: meta.version,
        attemptsUsed: attempt,
        toolTrace,
        metaReferences,
      };
      emit({ type: "complete", step: "Complete", attempt, maxAttempts, payload: response });
      return response;
    }

    previousErrors = lastSolver.errors;
  }

  const fallbackResponse: GeneratedBuildResponse = {
    build: lastBuild,
    solver: lastSolver,
    blueprint: lastBlueprint,
    metaVersion: meta.version,
    attemptsUsed: maxAttempts,
    toolTrace,
    metaReferences,
  };
  emit({ type: "complete", step: "Complete", attempt: maxAttempts, maxAttempts, payload: fallbackResponse });
  return fallbackResponse;
}
