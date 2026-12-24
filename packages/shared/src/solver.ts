import {
  ALL_STATS,
  ATTUNEMENT_STATS,
  AiBuildBlueprint,
  AttunementStatKey,
  BuildInput,
  CORE_STATS,
  CoreStatKey,
  FilterConstraints,
  GameDatabase,
  MissingRequirement,
  PartialStatMap,
  ProgressionStep,
  STAT_LABELS,
  SolverIssue,
  SolverResult,
  StatKey,
  StatMap,
  createEmptyStats,
} from "./types";

export const MAX_INVESTABLE_POINTS = 330;
export const MAX_STAT_CAP = 100;
export const SHRINE_MIN_POWER = 8;
export const SHRINE_CORE_WEAPON_DROP_CAP = 25;
export const SHRINE_OF_MASTERY_MAX_REDUCTION = 3;

const MAJOR_CORE_BREAKPOINTS: Record<CoreStatKey, number[]> = {
  STR: [25, 40, 90, 100],
  FTD: [25, 40, 50, 90, 100],
  AGL: [25, 40, 50, 60, 65],
  INT: [25, 30, 40, 45, 85],
  WIL: [25, 35, 40, 50, 80, 100],
  CHA: [25, 50, 55, 60, 75],
};

export function isAttunementStat(stat: StatKey): stat is AttunementStatKey {
  return (ATTUNEMENT_STATS as string[]).includes(stat);
}

export function isCoreStat(stat: StatKey): stat is CoreStatKey {
  return (CORE_STATS as string[]).includes(stat);
}

/**
 * Computes Deepwoken Power (1..20) from manually invested attribute points (0..330).
 * Creation allocates 30 points at Power 1; every 15 invested points thereafter grants +1 Power up to Power 20 (315..330 pts).
 */
export function calculatePower(investedPoints: number): number {
  const clamped = Math.max(0, Math.floor(investedPoints));
  if (clamped < 45) return 1;
  return Math.min(20, 1 + Math.floor((clamped - 30) / 15));
}

export function sumStats(stats: StatMap): number {
  let total = 0;
  for (const key of ALL_STATS) {
    total += stats[key] ?? 0;
  }
  return total;
}

export function normalizeStats(partial?: PartialStatMap): StatMap {
  const out = createEmptyStats();
  if (!partial) return out;
  for (const key of ALL_STATS) {
    const val = partial[key];
    if (typeof val === "number" && Number.isFinite(val)) {
      out[key] = Math.trunc(val);
    }
  }
  return out;
}

/**
 * Exact deterministic Shrine of Order redistribution algorithm:
 * - Only attributes with >= 1 manually invested point participate.
 * - Core and Weapon attributes have a 25-point maximum reduction cap.
 * - Attunement attributes have NO reduction cap (can drop all the way to 1).
 * - Total stat points across participating attributes are strictly conserved, with remainder distributed deterministically.
 */
export function simulateShrineOfOrder(
  baseStats: StatMap,
  preShrineInvested: StatMap
): { afterShrineStats: StatMap; participatingStats: StatKey[] } {
  const preTotal = createEmptyStats();
  for (const k of ALL_STATS) {
    preTotal[k] = (baseStats[k] ?? 0) + Math.max(0, preShrineInvested[k] ?? 0);
  }

  const participating = ALL_STATS.filter((k) => (preShrineInvested[k] ?? 0) >= 1);
  if (participating.length <= 1) {
    return { afterShrineStats: { ...preTotal }, participatingStats: participating };
  }

  const floorVal: Partial<Record<StatKey, number>> = {};
  let totalPool = 0;
  for (const k of participating) {
    totalPool += preTotal[k];
    if (isAttunementStat(k)) {
      floorVal[k] = 1;
    } else {
      floorVal[k] = Math.max(1, preTotal[k] - SHRINE_CORE_WEAPON_DROP_CAP);
    }
  }

  const locked = new Map<StatKey, number>();

  while (true) {
    const unlocked = participating.filter((k) => !locked.has(k));
    if (unlocked.length === 0) break;

    let lockedSum = 0;
    for (const v of locked.values()) lockedSum += v;

    const remainingPool = totalPool - lockedSum;
    const avg = Math.floor(remainingPool / unlocked.length);

    let lockedAny = false;
    for (const k of unlocked) {
      const fl = floorVal[k]!;
      if (avg < fl) {
        locked.set(k, fl);
        lockedAny = true;
      }
    }

    if (!lockedAny) {
      const after = { ...preTotal };
      for (const [k, v] of locked.entries()) {
        after[k] = v;
      }
      const rem = remainingPool - avg * unlocked.length;
      for (let i = 0; i < unlocked.length; i++) {
        const k = unlocked[i];
        after[k] = Math.min(MAX_STAT_CAP, avg + (i < rem ? 1 : 0));
      }
      return { afterShrineStats: after, participatingStats: participating };
    }
  }

  const fallback = { ...preTotal };
  for (const [k, v] of locked.entries()) {
    fallback[k] = v;
  }
  return { afterShrineStats: fallback, participatingStats: participating };
}

function buildProgressionPlan(
  input: BuildInput,
  db: GameDatabase,
  preStats: StatMap,
  afterShrine: StatMap,
  postStats: StatMap,
  powerAtShrine: number,
  finalPower: number
): ProgressionStep[] {
  const race = db.races.find((r) => r.id === input.raceId)?.name ?? input.raceId;
  const origin = db.origins.find((o) => o.id === input.originId)?.name ?? input.originId;
  const weapon = db.weapons.find((w) => w.id === input.weaponId)?.name ?? input.weaponId;
  const oath = db.oaths.find((o) => o.id === input.oathId)?.name ?? input.oathId;
  const bell = db.bells.find((b) => b.id === input.bellId)?.name ?? input.bellId;

  const preHighlights = ALL_STATS.filter((k) => preStats[k] >= 20)
    .map((k) => `${preStats[k]} ${k}`)
    .join(", ");
  const postHighlights = ALL_STATS.filter((k) => postStats[k] >= 20)
    .map((k) => `${postStats[k]} ${k}`)
    .join(", ");
  const preTalents = input.preShrineTalentIds
    .map((id) => db.talents.find((t) => t.id === id)?.name ?? id)
    .slice(0, 6)
    .join(", ");

  const steps: ProgressionStep[] = [
    {
      powerRange: "Power 1",
      phase: "Creation",
      title: `Spawn as ${race} (${origin})`,
      details: `Choose ${origin} origin. Invest starting creation points toward your primary Pre-Shrine breakpoints (${preHighlights || "Core attributes"}).`,
    },
  ];

  if (input.useShrineOfOrder) {
    steps.push(
      {
        powerRange: `Power 1 → ${powerAtShrine}`,
        phase: "Pre-Shrine",
        title: "Farm Pre-Shrine Breakpoints & Talents",
        details: `Level strictly to Power ${powerAtShrine} (${preHighlights}). Lock in Pre-Shrine talents: ${preTalents || "core utility cards"}. Do NOT take an Oath yet.`,
      },
      {
        powerRange: `Power ${powerAtShrine}`,
        phase: "Shrine of Order",
        title: "Visit Temple of Hearts (10 Knowledge)",
        details: `Activate Shrine of Order at Power ${powerAtShrine} with 10 Knowledge. Attributes average down cleanly (${ALL_STATS.filter((k) => afterShrine[k] !== preStats[k])
          .map((k) => `${k}: ${preStats[k]}→${afterShrine[k]}`)
          .join(", ") || "balanced"}).`,
      },
      {
        powerRange: `Power ${powerAtShrine} → ${finalPower}`,
        phase: "Post-Shrine",
        title: `Unlock ${oath} & Push Final Breakpoints`,
        details: `Invest remaining points into ${postHighlights}. Acquire ${oath}, equip ${weapon}, and upgrade primary Mantras to Level 5.`,
      }
    );
  } else {
    steps.push({
      powerRange: `Power 1 → ${finalPower}`,
      phase: "Post-Shrine",
      title: `Linear Progression to ${oath} & ${weapon}`,
      details: `Progress directly toward ${postHighlights}. Unlock ${oath} and core talents without Shrine of Order.`,
    });
  }

  steps.push({
    powerRange: "Power 20",
    phase: "Endgame",
    title: `Resonance (${bell}) & Layer 2 Polish`,
    details: `Roll ${bell} resonance, apply your weapon enchant, optimize mantra modifiers (sparks/gems), and verify all talents at Power 20.`,
  });

  return steps;
}

/**
 * Pure deterministic Deepwoken Math & Validation Engine.
 * Evaluates a BuildInput against the active GameDatabase and optional FilterConstraints.
 */
export function solveBuild(
  input: BuildInput,
  db: GameDatabase,
  constraints?: FilterConstraints
): SolverResult {
  const errors: SolverIssue[] = [];
  const warnings: SolverIssue[] = [];
  const missingReqs: MissingRequirement[] = [];

  const race = db.races.find((r) => r.id === input.raceId);
  const weapon = db.weapons.find((w) => w.id === input.weaponId);
  const oath = db.oaths.find((o) => o.id === input.oathId);

  if (!race) {
    errors.push({ code: "INVALID_RACE", severity: "error", message: `Unknown race/aspect: ${input.raceId}` });
  }
  if (!weapon) {
    errors.push({ code: "INVALID_WEAPON", severity: "error", message: `Unknown weapon: ${input.weaponId}` });
  }
  if (!oath) {
    errors.push({ code: "INVALID_OATH", severity: "error", message: `Unknown oath: ${input.oathId}` });
  }

  // 1. Base (innate racial/aspect) stats — tracked separately from 330 investable points
  const baseStats = normalizeStats(race?.innateStats);
  const innatePointsTotal = sumStats(baseStats);

  // 2. Pre-Shrine investment & totals
  const preShrineInvested = normalizeStats(input.preShrineInvested);
  for (const k of ALL_STATS) {
    if (preShrineInvested[k] < 0) {
      errors.push({
        code: "NEGATIVE_INVESTMENT",
        severity: "error",
        stat: k,
        message: `Pre-shrine investment in ${STAT_LABELS[k]} cannot be negative.`,
      });
      preShrineInvested[k] = 0;
    }
  }

  const preShrineStats = createEmptyStats();
  for (const k of ALL_STATS) {
    preShrineStats[k] = baseStats[k] + preShrineInvested[k];
    if (preShrineStats[k] > MAX_STAT_CAP) {
      errors.push({
        code: "STAT_CAP_EXCEEDED",
        severity: "error",
        stat: k,
        message: `Pre-shrine ${STAT_LABELS[k]} (${preShrineStats[k]}) exceeds the hard cap of ${MAX_STAT_CAP}.`,
      });
    }
  }

  const preShrineInvestedTotal = sumStats(preShrineInvested);
  const powerAtShrine = calculatePower(preShrineInvestedTotal);

  // 3. Shrine of Order simulation & legality rules
  let afterShrineStats = { ...preShrineStats };
  if (input.useShrineOfOrder) {
    if (constraints?.mechanicBans.includes("no_shrine_of_order")) {
      errors.push({
        code: "MECHANIC_BANNED_SHRINE",
        severity: "error",
        message: "Shrine of Order is banned by active filter constraints (No Shrine of Order).",
      });
    }
    if (powerAtShrine < SHRINE_MIN_POWER) {
      errors.push({
        code: "SHRINE_POWER_TOO_LOW",
        severity: "error",
        message: `Shrine of Order requires at least Power ${SHRINE_MIN_POWER} (135 invested points). Current Pre-Shrine Power is ${powerAtShrine} (${preShrineInvestedTotal} pts).`,
      });
    }
    if (constraints && powerAtShrine > constraints.maxShrinePower) {
      errors.push({
        code: "SHRINE_POWER_EXCEEDS_MAX",
        severity: "error",
        message: `Pre-Shrine Power (${powerAtShrine}) exceeds configured Max Shrine Power limit (${constraints.maxShrinePower}).`,
      });
    }
    if (input.oathTakenPreShrine && input.oathId !== "oathless") {
      errors.push({
        code: "OATH_BEFORE_SHRINE",
        severity: "error",
        entityId: input.oathId,
        message: `Cannot use Shrine of Order with an active Oath (${oath?.name ?? input.oathId}). Only Oathless is permitted before Shrine.`,
      });
    }
    const sim = simulateShrineOfOrder(baseStats, preShrineInvested);
    afterShrineStats = sim.afterShrineStats;
  }

  // 4. Shrine of Mastery (-3 total stat reallocation)
  const masteryAdj = normalizeStats(input.shrineOfMasteryAdjustments);
  const afterMasteryStats = { ...afterShrineStats };
  let totalMasteryReduction = 0;

  for (const k of ALL_STATS) {
    const delta = masteryAdj[k];
    if (delta > 0) {
      errors.push({
        code: "MASTERY_POSITIVE_DELTA",
        severity: "error",
        stat: k,
        message: `Shrine of Mastery adjustment for ${STAT_LABELS[k]} must be negative or zero (got +${delta}).`,
      });
    } else if (delta < 0) {
      totalMasteryReduction += Math.abs(delta);
      const nextVal = afterShrineStats[k] + delta;
      if (nextVal < baseStats[k]) {
        errors.push({
          code: "MASTERY_BELOW_BASE",
          severity: "error",
          stat: k,
          message: `Shrine of Mastery cannot drop ${STAT_LABELS[k]} (${nextVal}) below innate Aspect base (${baseStats[k]}).`,
        });
      }
      afterMasteryStats[k] = Math.max(baseStats[k], nextVal);
    }
  }

  if (totalMasteryReduction > 0 && constraints && !constraints.allowShrineOfMastery) {
    errors.push({
      code: "SHRINE_OF_MASTERY_DISALLOWED",
      severity: "error",
      message: "Shrine of Mastery is disabled by active filter constraints.",
    });
  }
  if (totalMasteryReduction > SHRINE_OF_MASTERY_MAX_REDUCTION) {
    errors.push({
      code: "SHRINE_OF_MASTERY_LIMIT",
      severity: "error",
      message: `Shrine of Mastery allows at most -${SHRINE_OF_MASTERY_MAX_REDUCTION} total stat adjustment (requested -${totalMasteryReduction}).`,
    });
  }

  // 5. Post-Shrine investment & final stats
  const postShrineInvested = normalizeStats(input.postShrineInvested);
  const postShrineStats = createEmptyStats();
  const shrineDeltas = createEmptyStats();

  for (const k of ALL_STATS) {
    if (postShrineInvested[k] < 0) {
      errors.push({
        code: "NEGATIVE_INVESTMENT",
        severity: "error",
        stat: k,
        message: `Post-shrine investment in ${STAT_LABELS[k]} cannot be negative.`,
      });
      postShrineInvested[k] = 0;
    }
    postShrineStats[k] = afterMasteryStats[k] + postShrineInvested[k];
    shrineDeltas[k] = afterShrineStats[k] - preShrineStats[k];

    if (postShrineStats[k] > MAX_STAT_CAP) {
      errors.push({
        code: "STAT_CAP_EXCEEDED",
        severity: "error",
        stat: k,
        message: `Post-shrine ${STAT_LABELS[k]} (${postShrineStats[k]}) exceeds the hard cap of ${MAX_STAT_CAP}.`,
      });
    }
  }

  // Exact investable point accounting (innate racial bonuses excluded from the 330 cap)
  const pointsUsed = sumStats(postShrineStats) - innatePointsTotal;
  const pointsRemaining = MAX_INVESTABLE_POINTS - pointsUsed;
  const finalPower = calculatePower(pointsUsed);

  if (pointsUsed > MAX_INVESTABLE_POINTS) {
    errors.push({
      code: "BUDGET_EXCEEDED",
      severity: "error",
      message: `Build invests ${pointsUsed} points, exceeding the Power 20 cap of ${MAX_INVESTABLE_POINTS} by ${pointsUsed - MAX_INVESTABLE_POINTS} points.`,
    });
  } else if (pointsRemaining > 15) {
    warnings.push({
      code: "UNSPENT_POINTS",
      severity: "warning",
      message: `${pointsRemaining} investable points remain unspent (Power ${finalPower}/20).`,
    });
  }

  // 6. Weapon & Oath stat requirement verification
  if (weapon) {
    const missing: PartialStatMap = {};
    for (const [stat, req] of Object.entries(weapon.statReqs) as [StatKey, number][]) {
      if (postShrineStats[stat] < req) {
        missing[stat] = req - postShrineStats[stat];
      }
    }
    if (Object.keys(missing).length > 0) {
      missingReqs.push({
        entityType: "weapon",
        entityId: weapon.id,
        entityName: weapon.name,
        phase: "post-shrine",
        missingStats: missing,
      });
      errors.push({
        code: "WEAPON_REQ_UNMET",
        severity: "error",
        entityId: weapon.id,
        message: `Weapon "${weapon.name}" requirements unmet post-shrine: ${Object.entries(missing)
          .map(([s, d]) => `need +${d} ${s}`)
          .join(", ")}.`,
      });
    }
  }

  const activeAttunements = ATTUNEMENT_STATS.filter(
    (a) => postShrineStats[a] > 0 || preShrineStats[a] > 0 || input.attunements.includes(a)
  );

  if (oath) {
    const missing: PartialStatMap = {};
    for (const [stat, req] of Object.entries(oath.statReqs) as [StatKey, number][]) {
      if (postShrineStats[stat] < req) {
        missing[stat] = req - postShrineStats[stat];
      }
    }
    if (Object.keys(missing).length > 0) {
      missingReqs.push({
        entityType: "oath",
        entityId: oath.id,
        entityName: oath.name,
        phase: "post-shrine",
        missingStats: missing,
      });
      errors.push({
        code: "OATH_REQ_UNMET",
        severity: "error",
        entityId: oath.id,
        message: `Oath "${oath.name}" requirements unmet post-shrine: ${Object.entries(missing)
          .map(([s, d]) => `need +${d} ${s}`)
          .join(", ")}.`,
      });
    }

    if (oath.forbiddenAttunements) {
      const investedAttunements = ATTUNEMENT_STATS.filter((a) => postShrineStats[a] > 0 || preShrineStats[a] > 0);
      if (investedAttunements.length > 0 || input.attunements.length > 0) {
        errors.push({
          code: "SILENTHEART_FORBIDS_ATTUNEMENTS",
          severity: "error",
          entityId: oath.id,
          message: `Oath "${oath.name}" requires Attunementless (0 points in all attunements). Found: ${
            [...new Set([...investedAttunements, ...input.attunements])].join(", ")
          }.`,
        });
      }
      if (input.mantraIds.length > 0) {
        errors.push({
          code: "SILENTHEART_FORBIDS_MANTRAS",
          severity: "error",
          entityId: oath.id,
          message: `Oath "${oath.name}" cannot equip Mantras (${input.mantraIds.length} selected).`,
        });
      }
    }
  }

  // 7. Talent prerequisite, stat requirement, mutual exclusive, and Pre-Shrine Discipline checks
  const preTalentSet = new Set(input.preShrineTalentIds);
  const postTalentSet = new Set(input.postShrineTalentIds);
  const allTalentIds = Array.from(new Set([...input.preShrineTalentIds, ...input.postShrineTalentIds]));
  const allTalentSet = new Set(allTalentIds);
  const unlockedTalents: string[] = [];

  for (const tid of input.preShrineTalentIds) {
    const talent = db.talents.find((t) => t.id === tid);
    if (!talent) {
      errors.push({ code: "UNKNOWN_TALENT", severity: "error", entityId: tid, message: `Unknown pre-shrine talent: ${tid}` });
      continue;
    }
    if (talent.oathReq && input.useShrineOfOrder && talent.oathReq !== "oathless") {
      errors.push({
        code: "OATH_TALENT_PRE_SHRINE",
        severity: "error",
        entityId: tid,
        message: `Oath talent "${talent.name}" cannot be taken before Shrine of Order.`,
      });
    }
    const missing: PartialStatMap = {};
    for (const [stat, req] of Object.entries(talent.statReqs) as [StatKey, number][]) {
      if (preShrineStats[stat] < req) missing[stat] = req - preShrineStats[stat];
    }
    const missingPrereqs = (talent.prerequisites ?? []).filter((p) => !preTalentSet.has(p));
    if (Object.keys(missing).length > 0 || missingPrereqs.length > 0) {
      missingReqs.push({
        entityType: "talent",
        entityId: talent.id,
        entityName: talent.name,
        phase: "pre-shrine",
        missingStats: missing,
        missingPrerequisites: missingPrereqs.length > 0 ? missingPrereqs : undefined,
      });
      errors.push({
        code: "PRE_TALENT_REQ_UNMET",
        severity: "error",
        entityId: talent.id,
        message: `Pre-shrine talent "${talent.name}" requirements unmet (${Object.entries(missing)
          .map(([s, d]) => `+${d} ${s}`)
          .join(", ")}${missingPrereqs.length ? ` missing prereqs: ${missingPrereqs.join(", ")}` : ""}).`,
      });
    } else {
      unlockedTalents.push(talent.id);
    }

    // Pre-Shrine Discipline guardrail: scaling talents nerfed when stat drops post-shrine
    if (input.useShrineOfOrder && talent.nerfedOnStatDrop) {
      const droppedStats = (Object.entries(talent.statReqs) as [StatKey, number][]).filter(
        ([stat, req]) => postShrineStats[stat] < req
      );
      if (droppedStats.length > 0) {
        const msg = `Pre-Shrine Discipline: "${talent.name}" loses scaling potency when ${droppedStats
          .map(([s, req]) => `${s} drops to ${postShrineStats[s]} (< ${req})`)
          .join(", ")}. Take it Post-Shrine or keep the stat capped.`;
        if (constraints?.enforcePreShrineDiscipline) {
          errors.push({ code: "PRESHRINE_SCALING_NERF", severity: "error", entityId: talent.id, message: msg });
        } else {
          warnings.push({ code: "PRESHRINE_SCALING_NERF", severity: "warning", entityId: talent.id, message: msg });
        }
      }
    }
  }

  for (const tid of input.postShrineTalentIds) {
    const talent = db.talents.find((t) => t.id === tid);
    if (!talent) {
      errors.push({ code: "UNKNOWN_TALENT", severity: "error", entityId: tid, message: `Unknown post-shrine talent: ${tid}` });
      continue;
    }
    if (talent.oathReq && talent.oathReq !== input.oathId) {
      errors.push({
        code: "TALENT_OATH_MISMATCH",
        severity: "error",
        entityId: talent.id,
        message: `Talent "${talent.name}" requires Oath "${talent.oathReq}", but build uses "${input.oathId}".`,
      });
    }
    const missing: PartialStatMap = {};
    for (const [stat, req] of Object.entries(talent.statReqs) as [StatKey, number][]) {
      if (postShrineStats[stat] < req) missing[stat] = req - postShrineStats[stat];
    }
    const missingPrereqs = (talent.prerequisites ?? []).filter((p) => !allTalentSet.has(p));
    if (Object.keys(missing).length > 0 || missingPrereqs.length > 0) {
      missingReqs.push({
        entityType: "talent",
        entityId: talent.id,
        entityName: talent.name,
        phase: "post-shrine",
        missingStats: missing,
        missingPrerequisites: missingPrereqs.length > 0 ? missingPrereqs : undefined,
      });
      errors.push({
        code: "POST_TALENT_REQ_UNMET",
        severity: "error",
        entityId: talent.id,
        message: `Post-shrine talent "${talent.name}" requirements unmet (${Object.entries(missing)
          .map(([s, d]) => `+${d} ${s}`)
          .join(", ")}${missingPrereqs.length ? ` missing prereqs: ${missingPrereqs.join(", ")}` : ""}).`,
      });
    } else if (!unlockedTalents.includes(talent.id)) {
      unlockedTalents.push(talent.id);
    }
  }

  // Mutual exclusive talents check
  const checkedExclusivePairs = new Set<string>();
  for (const tid of allTalentIds) {
    const talent = db.talents.find((t) => t.id === tid);
    if (!talent?.mutuallyExclusiveWith) continue;
    for (const conflictId of talent.mutuallyExclusiveWith) {
      if (allTalentSet.has(conflictId)) {
        const pairKey = [tid, conflictId].sort().join("::");
        if (!checkedExclusivePairs.has(pairKey)) {
          checkedExclusivePairs.add(pairKey);
          const other = db.talents.find((t) => t.id === conflictId);
          errors.push({
            code: "MUTUALLY_EXCLUSIVE_TALENTS",
            severity: "error",
            entityId: tid,
            message: `Mutually exclusive talents selected: "${talent.name}" cannot coexist with "${other?.name ?? conflictId}".`,
          });
        }
      }
    }
  }

  // 8. Mantra requirement checks
  for (const mid of input.mantraIds) {
    const mantra = db.mantras.find((m) => m.id === mid);
    if (!mantra) {
      errors.push({ code: "UNKNOWN_MANTRA", severity: "error", entityId: mid, message: `Unknown mantra: ${mid}` });
      continue;
    }
    if (mantra.oathReq && mantra.oathReq !== input.oathId) {
      errors.push({
        code: "MANTRA_OATH_MISMATCH",
        severity: "error",
        entityId: mantra.id,
        message: `Mantra "${mantra.name}" requires Oath "${mantra.oathReq}".`,
      });
    }
    const missing: PartialStatMap = {};
    for (const [stat, req] of Object.entries(mantra.statReqs) as [StatKey, number][]) {
      if (postShrineStats[stat] < req) missing[stat] = req - postShrineStats[stat];
    }
    if (Object.keys(missing).length > 0) {
      missingReqs.push({
        entityType: "mantra",
        entityId: mantra.id,
        entityName: mantra.name,
        phase: "post-shrine",
        missingStats: missing,
      });
      errors.push({
        code: "MANTRA_REQ_UNMET",
        severity: "error",
        entityId: mantra.id,
        message: `Mantra "${mantra.name}" requirements unmet post-shrine: ${Object.entries(missing)
          .map(([s, d]) => `+${d} ${s}`)
          .join(", ")}.`,
      });
    }
  }

  // 9. Active Do / Don't Filter Constraints & Meta Guardrails
  if (constraints) {
    if (constraints.lockedRaceId && input.raceId !== constraints.lockedRaceId) {
      errors.push({
        code: "LOCKED_RACE_VIOLATION",
        severity: "error",
        message: `Race must be locked to "${constraints.lockedRaceId}" (got "${input.raceId}").`,
      });
    }
    if (constraints.lockedOriginId && input.originId !== constraints.lockedOriginId) {
      errors.push({
        code: "LOCKED_ORIGIN_VIOLATION",
        severity: "error",
        message: `Origin must be locked to "${constraints.lockedOriginId}" (got "${input.originId}").`,
      });
    }
    if (constraints.lockedWeaponId && input.weaponId !== constraints.lockedWeaponId) {
      errors.push({
        code: "LOCKED_WEAPON_VIOLATION",
        severity: "error",
        message: `Weapon must be locked to "${constraints.lockedWeaponId}" (got "${input.weaponId}").`,
      });
    }
    if (constraints.lockedWeaponClass && weapon && weapon.weaponClass !== constraints.lockedWeaponClass) {
      errors.push({
        code: "LOCKED_WEAPON_CLASS_VIOLATION",
        severity: "error",
        message: `Weapon class must be ${constraints.lockedWeaponClass} (got ${weapon.weaponClass}).`,
      });
    }
    if (constraints.lockedOathId && input.oathId !== constraints.lockedOathId) {
      errors.push({
        code: "LOCKED_OATH_VIOLATION",
        severity: "error",
        message: `Oath must be locked to "${constraints.lockedOathId}" (got "${input.oathId}").`,
      });
    }
    if (constraints.lockedPrimaryAttunement) {
      if (constraints.lockedPrimaryAttunement === "Attunementless") {
        if (activeAttunements.length > 0) {
          errors.push({
            code: "LOCKED_ATTUNEMENTLESS_VIOLATION",
            severity: "error",
            message: `Build is locked to Attunementless, but uses: ${activeAttunements.join(", ")}.`,
          });
        }
      } else if (postShrineStats[constraints.lockedPrimaryAttunement] <= 0) {
        errors.push({
          code: "LOCKED_ATTUNEMENT_VIOLATION",
          severity: "error",
          stat: constraints.lockedPrimaryAttunement,
          message: `Build is locked to primary attunement ${STAT_LABELS[constraints.lockedPrimaryAttunement]}, which has 0 investment.`,
        });
      }
    }
    if (constraints.lockedSecondaryAttunement && postShrineStats[constraints.lockedSecondaryAttunement] <= 0) {
      errors.push({
        code: "LOCKED_SECONDARY_ATTUNEMENT_VIOLATION",
        severity: "error",
        stat: constraints.lockedSecondaryAttunement,
        message: `Build requires secondary attunement ${STAT_LABELS[constraints.lockedSecondaryAttunement]}.`,
      });
    }

    for (const reqTalentId of constraints.mandatoryTalentIds) {
      if (!allTalentSet.has(reqTalentId)) {
        const t = db.talents.find((x) => x.id === reqTalentId);
        errors.push({
          code: "MANDATORY_TALENT_MISSING",
          severity: "error",
          entityId: reqTalentId,
          message: `Mandatory talent "${t?.name ?? reqTalentId}" is missing from the build.`,
        });
      }
    }

    if (constraints.bannedOathIds.includes(input.oathId)) {
      errors.push({
        code: "BANNED_OATH",
        severity: "error",
        entityId: input.oathId,
        message: `Oath "${oath?.name ?? input.oathId}" is blacklisted by user constraints.`,
      });
    }
    if (constraints.bannedWeaponIds.includes(input.weaponId)) {
      errors.push({
        code: "BANNED_WEAPON",
        severity: "error",
        entityId: input.weaponId,
        message: `Weapon "${weapon?.name ?? input.weaponId}" is blacklisted by user constraints.`,
      });
    }
    for (const bannedTid of constraints.bannedTalentIds) {
      if (allTalentSet.has(bannedTid)) {
        const t = db.talents.find((x) => x.id === bannedTid);
        errors.push({
          code: "BANNED_TALENT",
          severity: "error",
          entityId: bannedTid,
          message: `Talent "${t?.name ?? bannedTid}" is blacklisted by user constraints.`,
        });
      }
    }

    if (constraints.mechanicBans.includes("no_attunementless") && activeAttunements.length === 0) {
      errors.push({
        code: "MECHANIC_BANNED_ATTUNEMENTLESS",
        severity: "error",
        message: "Attunementless builds are banned by active filter constraints (No Attunementless).",
      });
    }
    if (constraints.mechanicBans.includes("no_heretics_sutra") && allTalentSet.has("heretics-sutra")) {
      errors.push({
        code: "MECHANIC_BANNED_HERETICS",
        severity: "error",
        entityId: "heretics-sutra",
        message: "Heretic's Sutra is banned by active filter constraints (No Heretic's Sutra).",
      });
    }
    if (constraints.mechanicBans.includes("no_multi_attunement")) {
      const postAtts = ATTUNEMENT_STATS.filter((a) => postShrineStats[a] > 0);
      if (postAtts.length > 1) {
        errors.push({
          code: "MECHANIC_BANNED_MULTI_ATTUNEMENT",
          severity: "error",
          message: `Multi-attunement is banned by active filter constraints (found ${postAtts.join(", ")}).`,
        });
      }
    }

    // Survivability Floor Guardrail
    if (constraints.survivabilityFloorFortitude > 0 && postShrineStats.FTD < constraints.survivabilityFloorFortitude) {
      errors.push({
        code: "SURVIVABILITY_FLOOR_UNMET",
        severity: "error",
        stat: "FTD",
        message: `Survivability Floor requires at least ${constraints.survivabilityFloorFortitude} Fortitude post-shrine (current: ${postShrineStats.FTD}).`,
      });
    }

    // Level 5 Mantra Guardrail (80 Primary Attunement post-shrine)
    const primaryAtt = input.attunements[0] ?? ATTUNEMENT_STATS.find((a) => postShrineStats[a] > 0);
    if (constraints.enforceLevel5Mantra && primaryAtt && !oath?.forbiddenAttunements) {
      if (postShrineStats[primaryAtt] < 80) {
        errors.push({
          code: "LEVEL_5_MANTRA_UNMET",
          severity: "error",
          stat: primaryAtt,
          message: `Level 5 Mantra Enforcement requires at least 80 ${STAT_LABELS[primaryAtt]} post-shrine (current: ${postShrineStats[primaryAtt]}).`,
        });
      }
    }

    // No Dead Stats Guardrail
    if (constraints.enforceNoDeadStats) {
      const postRequiredMax = createEmptyStats();
      if (weapon) {
        for (const [s, v] of Object.entries(weapon.statReqs) as [StatKey, number][]) {
          postRequiredMax[s] = Math.max(postRequiredMax[s], v);
        }
      }
      if (oath) {
        for (const [s, v] of Object.entries(oath.statReqs) as [StatKey, number][]) {
          postRequiredMax[s] = Math.max(postRequiredMax[s], v);
        }
      }
      for (const tid of input.postShrineTalentIds) {
        const t = db.talents.find((x) => x.id === tid);
        if (!t) continue;
        for (const [s, v] of Object.entries(t.statReqs) as [StatKey, number][]) {
          postRequiredMax[s] = Math.max(postRequiredMax[s], v);
        }
      }
      for (const mid of input.mantraIds) {
        const m = db.mantras.find((x) => x.id === mid);
        if (!m) continue;
        for (const [s, v] of Object.entries(m.statReqs) as [StatKey, number][]) {
          postRequiredMax[s] = Math.max(postRequiredMax[s], v);
        }
      }
      if (constraints.survivabilityFloorFortitude > 0) {
        postRequiredMax.FTD = Math.max(postRequiredMax.FTD, constraints.survivabilityFloorFortitude);
      }

      for (const stat of CORE_STATS) {
        const val = postShrineStats[stat];
        const manuallyPushed = input.useShrineOfOrder ? postShrineInvested[stat] > 0 : preShrineInvested[stat] > 0;
        const isWeaponScalingStat = Boolean(weapon?.scaling[stat]);

        if (!manuallyPushed || isWeaponScalingStat) continue;

        // Check stopping 1..4 points short of a major talent breakpoint
        const nearBreakpoint = MAJOR_CORE_BREAKPOINTS[stat].find(
          (bp) => val >= bp - 4 && val < bp && val !== postRequiredMax[stat]
        );
        if (nearBreakpoint) {
          errors.push({
            code: "DEAD_STAT_SHORT_BREAKPOINT",
            severity: "error",
            stat,
            message: `Dead Stat detected: ${val} ${STAT_LABELS[stat]} stops ${nearBreakpoint - val} point(s) short of the major ${nearBreakpoint} ${stat} talent breakpoint.`,
          });
        } else if (postRequiredMax[stat] > 0 && val > postRequiredMax[stat] + 5) {
          warnings.push({
            code: "DEAD_STAT_EXCESS",
            severity: "warning",
            stat,
            message: `${val} ${STAT_LABELS[stat]} invests ${val - postRequiredMax[stat]} excess points above your highest required ${stat} threshold (${postRequiredMax[stat]}).`,
          });
        }
      }
    }
  }

  // Validate optional Boons (max 2), Flaws (max 2), and Traits (max 12 total, max 6 each)
  if ((input.boonIds?.length ?? 0) > 2) {
    errors.push({
      code: "TOO_MANY_BOONS",
      severity: "error",
      message: `At most 2 Boons can be selected (selected ${input.boonIds?.length}).`,
    });
  }
  if ((input.flawIds?.length ?? 0) > 2) {
    errors.push({
      code: "TOO_MANY_FLAWS",
      severity: "error",
      message: `At most 2 Flaws can be selected (selected ${input.flawIds?.length}).`,
    });
  }
  const traits = input.traits ?? { vitality: 6, erudition: 2, proficiency: 2, songchant: 2 };
  const traitValues = [traits.vitality, traits.erudition, traits.proficiency, traits.songchant];
  const traitTotal = traitValues.reduce((a, b) => a + b, 0);
  if (traitValues.some((v) => v < 0 || v > 6)) {
    errors.push({
      code: "TRAIT_OUT_OF_RANGE",
      severity: "error",
      message: "Each Trait (Vitality, Erudition, Proficiency, Songchant) must be between 0 and 6.",
    });
  }
  if (traitTotal > 12) {
    errors.push({
      code: "TRAIT_BUDGET_EXCEEDED",
      severity: "error",
      message: `Total Trait points (${traitTotal}) exceed the Power 20 cap of 12.`,
    });
  }

  // Derived combat stats (HP, Ether, Sanity, Posture, Tempo)
  const outfit = db.outfits?.find((o) => o.id === input.outfitId);
  const hp = Math.round(
    180 +
      finalPower * 10 +
      postShrineStats.FTD * 0.5 +
      traits.vitality * 10 +
      (outfit?.hpBonus ?? 15) +
      (input.oathId === "oathless" ? 10 : 0) +
      (allTalentSet.has("breathing-exercise") ? 5 : 0)
  );
  const ether = Math.round(
    100 + postShrineStats.INT * 2 + postShrineStats.WIL * 1 + traits.erudition * 30
  );
  const sanity = Math.round(100 + postShrineStats.WIL * 2 + (input.raceId === "ganymede" ? 20 : 0));
  const posture = Math.round(25 + postShrineStats.STR * 0.2 + postShrineStats.FTD * 0.25 + (allTalentSet.has("bastion") ? 5 : 0));
  const tempo = Math.round(100 + traits.erudition * 12);

  const progressionPlan = buildProgressionPlan(
    input,
    db,
    preShrineStats,
    afterShrineStats,
    postShrineStats,
    powerAtShrine,
    finalPower
  );

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    pointsUsed,
    pointsRemaining,
    maxBudget: MAX_INVESTABLE_POINTS,
    innatePointsTotal,
    powerAtShrine,
    finalPower,
    baseStats,
    preShrineInvested,
    preShrineStats,
    afterShrineStats,
    afterMasteryStats,
    postShrineInvested,
    postShrineStats,
    shrineDeltas,
    unlockedTalents,
    missingReqs,
    progressionPlan,
    derivedStats: { hp, ether, sanity, posture, tempo },
  };
}

/**
 * Deterministic Blueprint Compiler:
 * Translates an AI Strategist's high-level AiBuildBlueprint (targets & talents, never final math)
 * into exact preShrineInvested + postShrineInvested allocations, runs Shrine of Order,
 * and optimizes leftover points cleanly without violating caps or dead-stat guardrails.
 */
export function compileBlueprintToBuildInput(
  blueprint: AiBuildBlueprint,
  db: GameDatabase,
  constraints?: FilterConstraints
): BuildInput {
  const race = db.races.find((r) => r.id === blueprint.raceId) ?? db.races[0];
  const weapon = db.weapons.find((w) => w.id === blueprint.weaponId) ?? db.weapons[0];
  const oath = db.oaths.find((o) => o.id === blueprint.oathId) ?? db.oaths[0];
  const baseStats = normalizeStats(race?.innateStats);

  // 1. Compute exact Pre-Shrine target totals from pre-shrine talents + blueprint hints
  const preTargets = createEmptyStats();
  if (blueprint.preShrineTargetStats) {
    for (const [k, v] of Object.entries(blueprint.preShrineTargetStats) as [StatKey, number][]) {
      preTargets[k] = Math.max(preTargets[k], v);
    }
  }
  for (const tid of blueprint.preShrineTalentIds) {
    const t = db.talents.find((x) => x.id === tid);
    if (!t) continue;
    for (const [k, v] of Object.entries(t.statReqs) as [StatKey, number][]) {
      preTargets[k] = Math.max(preTargets[k], v);
    }
  }

  // If using Shrine of Order, ensure at least 1 invested point in primary post-shrine dump stats
  // if needed, and ensure total preShrineInvested >= 135 (Power 8)
  const preShrineInvested = createEmptyStats();
  for (const k of ALL_STATS) {
    if (preTargets[k] > baseStats[k]) {
      preShrineInvested[k] = Math.min(MAX_STAT_CAP - baseStats[k], preTargets[k] - baseStats[k]);
    }
  }

  if (blueprint.useShrineOfOrder) {
    // Ensure primary attunement or weapon stat gets 1 point if blueprint wants it averaged up, only if not Silentheart
    if (!oath?.forbiddenAttunements && blueprint.attunements[0] && preShrineInvested[blueprint.attunements[0]] === 0) {
      preShrineInvested[blueprint.attunements[0]] = 1;
    }
    // Guarantee Power 8 minimum (135 invested points) pre-shrine by topping up the highest pre-shrine target or FTD/STR
    let preTotal = sumStats(preShrineInvested);
    if (preTotal < 135) {
      const deficit = 135 - preTotal;
      const topCandidates: StatKey[] = ["FTD", "WIL", "STR", "AGL", "CHA"];
      let rem = deficit;
      for (const s of topCandidates) {
        if (rem <= 0) break;
        const room = Math.max(0, 50 - (baseStats[s] + preShrineInvested[s]));
        const add = Math.min(rem, room);
        if (add > 0) {
          preShrineInvested[s] += add;
          rem -= add;
        }
      }
      if (rem > 0) {
        const room = MAX_STAT_CAP - (baseStats.FTD + preShrineInvested.FTD);
        preShrineInvested.FTD += Math.min(rem, room);
      }
    }
  }

  // 2. Simulate Shrine of Order + Mastery
  const afterShrine = blueprint.useShrineOfOrder
    ? simulateShrineOfOrder(baseStats, preShrineInvested).afterShrineStats
    : (() => {
        const s = createEmptyStats();
        for (const k of ALL_STATS) s[k] = baseStats[k] + preShrineInvested[k];
        return s;
      })();

  const masteryAdj = normalizeStats(blueprint.shrineOfMasteryAdjustments);
  const afterMastery = createEmptyStats();
  for (const k of ALL_STATS) {
    afterMastery[k] = Math.max(baseStats[k], afterShrine[k] + Math.min(0, masteryAdj[k]));
  }

  // 3. Compute exact Post-Shrine required targets
  const postTargets = createEmptyStats();
  if (blueprint.postShrineTargetStats) {
    for (const [k, v] of Object.entries(blueprint.postShrineTargetStats) as [StatKey, number][]) {
      postTargets[k] = Math.max(postTargets[k], v);
    }
  }
  if (weapon) {
    for (const [k, v] of Object.entries(weapon.statReqs) as [StatKey, number][]) {
      postTargets[k] = Math.max(postTargets[k], v);
    }
  }
  if (oath) {
    for (const [k, v] of Object.entries(oath.statReqs) as [StatKey, number][]) {
      postTargets[k] = Math.max(postTargets[k], v);
    }
  }
  for (const tid of blueprint.postShrineTalentIds) {
    const t = db.talents.find((x) => x.id === tid);
    if (!t) continue;
    for (const [k, v] of Object.entries(t.statReqs) as [StatKey, number][]) {
      postTargets[k] = Math.max(postTargets[k], v);
    }
  }
  for (const mid of blueprint.mantraIds) {
    const m = db.mantras.find((x) => x.id === mid);
    if (!m) continue;
    for (const [k, v] of Object.entries(m.statReqs) as [StatKey, number][]) {
      postTargets[k] = Math.max(postTargets[k], v);
    }
  }
  if (constraints?.survivabilityFloorFortitude) {
    postTargets.FTD = Math.max(postTargets.FTD, constraints.survivabilityFloorFortitude);
  }
  if (constraints?.enforceLevel5Mantra && !oath?.forbiddenAttunements && blueprint.attunements[0]) {
    postTargets[blueprint.attunements[0]] = Math.max(postTargets[blueprint.attunements[0]], 80);
  }

  const postShrineInvested = createEmptyStats();
  for (const k of ALL_STATS) {
    if (postTargets[k] > afterMastery[k]) {
      postShrineInvested[k] = Math.min(MAX_STAT_CAP - afterMastery[k], postTargets[k] - afterMastery[k]);
    }
  }

  // 4. If points remain under 330, invest leftovers cleanly into primary scaling weapon/attunement stat (never creating dead core stats!)
  const innateTotal = sumStats(baseStats);
  let used = 0;
  for (const k of ALL_STATS) {
    used += afterMastery[k] + postShrineInvested[k];
  }
  used -= innateTotal;

  let remaining = MAX_INVESTABLE_POINTS - used;
  if (remaining > 0 && weapon) {
    const scalingPriority: StatKey[] = [
      ...(Object.keys(weapon.scaling) as StatKey[]),
      ...(oath?.forbiddenAttunements ? [] : blueprint.attunements),
      weapon.weaponClass === "Heavy" ? "HVY" : weapon.weaponClass === "Medium" ? "MED" : "LHT",
    ];
    for (const stat of scalingPriority) {
      if (remaining <= 0) break;
      if (oath?.forbiddenAttunements && isAttunementStat(stat)) continue;
      const current = afterMastery[stat] + postShrineInvested[stat];
      const room = Math.max(0, MAX_STAT_CAP - current);
      const add = Math.min(remaining, room);
      if (add > 0) {
        postShrineInvested[stat] += add;
        remaining -= add;
      }
    }
  }

  return {
    title: blueprint.title,
    focus: blueprint.focus,
    raceId: blueprint.raceId,
    originId: blueprint.originId,
    weaponId: blueprint.weaponId,
    oathId: blueprint.oathId,
    oathTakenPreShrine: false,
    attunements: oath?.forbiddenAttunements ? [] : blueprint.attunements,
    murmurId: blueprint.murmurId,
    bellId: blueprint.bellId,
    enchantId: blueprint.enchantId,
    useShrineOfOrder: blueprint.useShrineOfOrder,
    preShrineInvested,
    postShrineInvested,
    shrineOfMasteryAdjustments: blueprint.shrineOfMasteryAdjustments ?? {},
    preShrineTalentIds: blueprint.preShrineTalentIds,
    postShrineTalentIds: blueprint.postShrineTalentIds,
    mantraIds: oath?.forbiddenAttunements ? [] : blueprint.mantraIds,
  };
}
