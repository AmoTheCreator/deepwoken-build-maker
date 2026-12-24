import { describe, expect, it } from "vitest";
import {
  BuildInput,
  DEFAULT_FILTER_CONSTRAINTS,
  FilterConstraints,
  SEED_GAME_DB,
  createEmptyStats,
  simulateShrineOfOrder,
  solveBuild,
} from "@deepwoken/shared";

function makeValidShadowBuild(overrides: Partial<BuildInput> = {}): BuildInput {
  return {
    title: "Test Shadowcast Medium",
    focus: "PvP",
    raceId: "adret", // +3 WIL, +2 CHA (5 innate pts outside 330 cap)
    originId: "lone-warrior",
    weaponId: "hero-blade-of-shadow", // 75 SDW
    oathId: "dawnwalker",
    oathTakenPreShrine: false,
    attunements: ["SDW"],
    murmurId: "ardour",
    bellId: "run-it-back",
    enchantId: "grim",
    useShrineOfOrder: true,
    // Pre-shrine invested: 40 + 40 + 32 + 23 + 1 = 136 pts (Power 8)
    // Pre-shrine totals: STR 40, AGL 40, WIL 35, CHA 25, SDW 1 (FTD 0 -> excluded!)
    preShrineInvested: { STR: 40, AGL: 40, WIL: 32, CHA: 23, SDW: 1 },
    // After shrine (5 stats, sum 141): 29, 28, 28, 28, 28
    // Post-shrine invested: FTD 50, SDW 52 (total SDW = 80), STR 0
    postShrineInvested: { FTD: 50, SDW: 52 },
    shrineOfMasteryAdjustments: {},
    preShrineTalentIds: ["showstopper", "ghost", "speed-demon", "charismatic-cast", "tough-love", "neuroplasticity"],
    postShrineTalentIds: ["exoskeleton", "to-the-finish", "dark-rift", "shadow-vortex-mastery"],
    mantraIds: ["eclipse-kick", "shadow-vortex", "rising-shadow"],
    ...overrides,
  };
}

describe("Deterministic Deepwoken Math & Validation Engine (solver.ts)", () => {
  it("tracks innate Race/Aspect +3/+2 points separately from the 330 investable point budget", () => {
    const build = makeValidShadowBuild({
      useShrineOfOrder: false,
      // Total invested = exactly 330 (50+50+40+35+25+50+80 = 330)
      preShrineInvested: { STR: 40, FTD: 50, AGL: 40, WIL: 37, CHA: 23, MED: 60, SDW: 80 },
      postShrineInvested: {},
      preShrineTalentIds: [],
      postShrineTalentIds: ["showstopper", "exoskeleton", "to-the-finish", "ghost", "charismatic-cast", "tough-love", "dark-rift"],
    });

    const res = solveBuild(build, SEED_GAME_DB, { ...DEFAULT_FILTER_CONSTRAINTS, enforceNoDeadStats: false });
    expect(res.innatePointsTotal).toBe(5); // Adret +3 WIL, +2 CHA
    expect(res.pointsUsed).toBe(330);
    expect(res.pointsRemaining).toBe(0);
    expect(res.finalPower).toBe(20);
    expect(res.valid).toBe(true);

    // Exceeding 330 by 1 point must fail BUDGET_EXCEEDED
    const over = solveBuild(
      { ...build, preShrineInvested: { ...build.preShrineInvested, SDW: 81 } },
      SEED_GAME_DB,
      { ...DEFAULT_FILTER_CONSTRAINTS, enforceNoDeadStats: false }
    );
    expect(over.valid).toBe(false);
    expect(over.errors.some((e) => e.code === "BUDGET_EXCEEDED")).toBe(true);
  });

  it("enforces the 25-point max reduction cap on Core and Weapon stats during Shrine of Order", () => {
    const base = createEmptyStats();
    // Core stat WIL = 80, Weapon stat HVY = 80, plus 4 low invested stats at 1
    const pre = { ...createEmptyStats(), WIL: 80, HVY: 80, STR: 1, FTD: 1, AGL: 1, CHA: 1 };
    const { afterShrineStats } = simulateShrineOfOrder(base, pre);

    // Raw average would be 164 / 6 = 27, which would drop WIL and HVY by 53 (> 25 cap).
    // Both WIL and HVY MUST lock at 80 - 25 = 55!
    expect(afterShrineStats.WIL).toBe(55);
    expect(afterShrineStats.HVY).toBe(55);
    // Remaining pool = 164 - 110 = 54 across 4 stats -> 14, 14, 13, 13
    expect(afterShrineStats.STR + afterShrineStats.FTD + afterShrineStats.AGL + afterShrineStats.CHA).toBe(54);
    // Total conserved strictly
    const totalAfter = Object.values(afterShrineStats).reduce((a, b) => a + b, 0);
    expect(totalAfter).toBe(164);
  });

  it("leaves Attunement reductions uncapped (down to minimum 1) during Shrine of Order", () => {
    const base = createEmptyStats();
    // FLM = 80 (Attunement, uncapped!), STR = 1, FTD = 1, AGL = 1
    const pre = { ...createEmptyStats(), FLM: 80, STR: 1, FTD: 1, AGL: 1 };
    const { afterShrineStats } = simulateShrineOfOrder(base, pre);

    // 83 / 4 = 20 remainder 3 -> 21, 21, 21, 20. FLM drops by 60 (uncapped!)
    expect(afterShrineStats.FLM).toBeLessThanOrEqual(21);
    expect(80 - afterShrineStats.FLM).toBeGreaterThan(25);
    expect(Object.values(afterShrineStats).reduce((a, b) => a + b, 0)).toBe(83);
  });

  it("excludes attributes with 0 manually invested points from Shrine of Order averaging (even with racial bonuses)", () => {
    // Vesperian innate: +3 FTD, +2 WIL
    const base = { ...createEmptyStats(), FTD: 3, WIL: 2 };
    // Invest in STR, AGL, CHA, SDW, but invest 0 in FTD and WIL
    const pre = { ...createEmptyStats(), STR: 60, AGL: 40, CHA: 40, SDW: 1 };
    const { afterShrineStats, participatingStats } = simulateShrineOfOrder(base, pre);

    expect(participatingStats).not.toContain("FTD");
    expect(participatingStats).not.toContain("WIL");
    expect(afterShrineStats.FTD).toBe(3);
    expect(afterShrineStats.WIL).toBe(2);
  });

  it("enforces Shrine of Mastery -3 rules and rejects >3 or disallowed usage", () => {
    const validMastery = solveBuild(
      makeValidShadowBuild({
        shrineOfMasteryAdjustments: { CHA: -3 },
      }),
      SEED_GAME_DB,
      { ...DEFAULT_FILTER_CONSTRAINTS, allowShrineOfMastery: true }
    );
    expect(validMastery.valid).toBe(true);
    expect(validMastery.afterMasteryStats.CHA).toBe(validMastery.afterShrineStats.CHA - 3);

    const tooMuchMastery = solveBuild(
      makeValidShadowBuild({
        shrineOfMasteryAdjustments: { CHA: -2, STR: -2 },
      }),
      SEED_GAME_DB,
      { ...DEFAULT_FILTER_CONSTRAINTS, allowShrineOfMastery: true }
    );
    expect(tooMuchMastery.valid).toBe(false);
    expect(tooMuchMastery.errors.some((e) => e.code === "SHRINE_OF_MASTERY_LIMIT")).toBe(true);

    const disabledMastery = solveBuild(
      makeValidShadowBuild({
        shrineOfMasteryAdjustments: { CHA: -1 },
      }),
      SEED_GAME_DB,
      { ...DEFAULT_FILTER_CONSTRAINTS, allowShrineOfMastery: false }
    );
    expect(disabledMastery.valid).toBe(false);
    expect(disabledMastery.errors.some((e) => e.code === "SHRINE_OF_MASTERY_DISALLOWED")).toBe(true);
  });

  it("rejects taking a non-Oathless Oath before Shrine of Order, while permitting Oathless", () => {
    const illegalOathPreShrine = solveBuild(
      makeValidShadowBuild({
        oathId: "dawnwalker",
        oathTakenPreShrine: true,
      }),
      SEED_GAME_DB,
      DEFAULT_FILTER_CONSTRAINTS
    );
    expect(illegalOathPreShrine.valid).toBe(false);
    expect(illegalOathPreShrine.errors.some((e) => e.code === "OATH_BEFORE_SHRINE")).toBe(true);

    const legalOathlessPreShrine = solveBuild(
      makeValidShadowBuild({
        oathId: "oathless",
        oathTakenPreShrine: true,
      }),
      SEED_GAME_DB,
      DEFAULT_FILTER_CONSTRAINTS
    );
    expect(legalOathlessPreShrine.valid).toBe(true);
  });

  it("rejects mutually exclusive talents (Ghost + Observation)", () => {
    const res = solveBuild(
      makeValidShadowBuild({
        preShrineTalentIds: ["showstopper", "ghost", "observation", "speed-demon"],
      }),
      SEED_GAME_DB,
      DEFAULT_FILTER_CONSTRAINTS
    );
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.code === "MUTUALLY_EXCLUSIVE_TALENTS")).toBe(true);
  });

  it("enforces Do/Don't meta guardrails: Dead Stats (37 STR), 80 Attunement Level 5, 50 FTD Floor, and Pre-Shrine Discipline", () => {
    // 1. Dead stat: stopping at 37 STR (3 short of 40 STR Showstopper)
    const deadStatBuild = makeValidShadowBuild({
      useShrineOfOrder: false,
      preShrineInvested: { STR: 37, FTD: 50, AGL: 40, SDW: 80 },
      postShrineInvested: {},
      preShrineTalentIds: [],
      postShrineTalentIds: ["exoskeleton", "to-the-finish", "ghost", "dark-rift"],
    });
    const deadRes = solveBuild(deadStatBuild, SEED_GAME_DB, DEFAULT_FILTER_CONSTRAINTS);
    expect(deadRes.valid).toBe(false);
    expect(deadRes.errors.some((e) => e.code === "DEAD_STAT_SHORT_BREAKPOINT")).toBe(true);

    // 2. Level 5 Mantra Enforcement (SDW < 80)
    const lowAttBuild = makeValidShadowBuild({
      postShrineInvested: { FTD: 50, SDW: 48 }, // 28 + 48 = 76 SDW (< 80!)
    });
    const attRes = solveBuild(lowAttBuild, SEED_GAME_DB, DEFAULT_FILTER_CONSTRAINTS);
    expect(attRes.valid).toBe(false);
    expect(attRes.errors.some((e) => e.code === "LEVEL_5_MANTRA_UNMET")).toBe(true);

    // 3. Survivability Floor (FTD < 50)
    const lowFtdBuild = makeValidShadowBuild({
      postShrineInvested: { FTD: 40, SDW: 52 },
      postShrineTalentIds: ["exoskeleton", "dark-rift"],
    });
    const ftdRes = solveBuild(lowFtdBuild, SEED_GAME_DB, DEFAULT_FILTER_CONSTRAINTS);
    expect(ftdRes.valid).toBe(false);
    expect(ftdRes.errors.some((e) => e.code === "SURVIVABILITY_FLOOR_UNMET")).toBe(true);

    // 4. Pre-Shrine Discipline: Reinforced Armor taken pre-shrine and dropped below 90 FTD post-shrine
    const strictPreDiscipline: FilterConstraints = {
      ...DEFAULT_FILTER_CONSTRAINTS,
      enforcePreShrineDiscipline: true,
    };
    const droppedReinforced = makeValidShadowBuild({
      preShrineInvested: { FTD: 90, WIL: 27, STR: 20, SDW: 1 }, // FTD 90 -> drops to 65 post-shrine
      postShrineInvested: { SDW: 55 },
      preShrineTalentIds: ["bastion", "reinforced-armor"],
      postShrineTalentIds: ["dark-rift"],
    });
    const discRes = solveBuild(droppedReinforced, SEED_GAME_DB, strictPreDiscipline);
    expect(discRes.valid).toBe(false);
    expect(discRes.errors.some((e) => e.code === "PRESHRINE_SCALING_NERF")).toBe(true);
  });
});
