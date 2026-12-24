import { describe, expect, it } from "vitest";
import { AiBuildBlueprint, BuildInput, DEFAULT_FILTER_CONSTRAINTS } from "@deepwoken/shared";
import { runBuildAgent, StrategistContext } from "../apps/web/src/lib/ai/buildAgent";

describe("AI Build Agent Auto-Correction Retry Loop (buildAgent.ts)", () => {
  it("feeds exact solver errors back when attempt 1 returns an over-budget build with a banned oath, and succeeds on attempt 2 with Wiki citations", async () => {
    const receivedErrorsPerAttempt: string[][] = [];

    const mockStrategist = async (
      ctx: StrategistContext
    ): Promise<{ blueprint: AiBuildBlueprint; rawBuildOverride?: BuildInput }> => {
      receivedErrorsPerAttempt.push((ctx.previousErrors ?? []).map((e) => e.code));

      if (ctx.attempt === 1) {
        // Attempt 1 intentionally violates TWO hard rules:
        // 1) Banned Oath ("contractor")
        // 2) Over 330-point budget (365 invested points)
        const illegalBlueprint: AiBuildBlueprint = {
          title: "Illegal Attempt 1 Build",
          focus: "PvP",
          raceId: "adret",
          originId: "lone-warrior",
          weaponId: "hero-blade-of-shadow",
          oathId: "contractor", // BANNED!
          attunements: ["SDW"],
          murmurId: "ardour",
          bellId: "run-it-back",
          enchantId: "grim",
          useShrineOfOrder: true,
          preShrineTalentIds: ["showstopper", "ghost"],
          postShrineTalentIds: ["exoskeleton", "to-the-finish", "dark-rift"],
          mantraIds: ["eclipse-kick"],
          synergyNotes: ["Draft 1"],
          reasoning: "Initial unverified draft",
          wikiCitations: ctx.wikiCitations,
        };

        const illegalRawBuild: BuildInput = {
          title: illegalBlueprint.title,
          focus: "PvP",
          raceId: "adret",
          originId: "lone-warrior",
          weaponId: "hero-blade-of-shadow",
          oathId: "contractor",
          attunements: ["SDW"],
          murmurId: "ardour",
          bellId: "run-it-back",
          enchantId: "grim",
          useShrineOfOrder: true,
          preShrineInvested: { STR: 90, AGL: 90, WIL: 80, CHA: 25, SDW: 1 }, // 286 pts
          postShrineInvested: { FTD: 50, SDW: 40 }, // +90 = 376 pts (> 330 cap!)
          preShrineTalentIds: ["showstopper", "ghost"],
          postShrineTalentIds: ["exoskeleton", "to-the-finish", "dark-rift"],
          mantraIds: ["eclipse-kick"],
        };

        return { blueprint: illegalBlueprint, rawBuildOverride: illegalRawBuild };
      }

      // Attempt 2 inspects exact solver errors fed back from attempt 1 and fixes both!
      expect(ctx.previousErrors?.some((e) => e.code === "BANNED_OATH")).toBe(true);
      expect(ctx.previousErrors?.some((e) => e.code === "BUDGET_EXCEEDED")).toBe(true);

      const fixedBlueprint: AiBuildBlueprint = {
        title: "Auto-Corrected Shadowcast Dawnwalker (PvP)",
        focus: "PvP",
        raceId: "adret",
        originId: "lone-warrior",
        weaponId: "hero-blade-of-shadow",
        oathId: "dawnwalker", // Switched away from banned contractor!
        attunements: ["SDW"],
        murmurId: "ardour",
        bellId: "run-it-back",
        enchantId: "grim",
        useShrineOfOrder: true,
        preShrineTalentIds: ["showstopper", "ghost", "speed-demon", "charismatic-cast", "tough-love", "neuroplasticity"],
        postShrineTalentIds: ["exoskeleton", "to-the-finish", "dark-rift", "shadow-vortex-mastery"],
        mantraIds: ["eclipse-kick", "shadow-vortex", "rising-shadow", "radiant-kick"],
        synergyNotes: ["Fixed over-budget spread and replaced banned Contractor oath with Dawnwalker."],
        reasoning: "Mathematically verified after trimming pre-shrine stats to respect the 330-point cap.",
        wikiCitations: ctx.wikiCitations,
      };

      return { blueprint: fixedBlueprint };
    };

    const progressSteps: string[] = [];
    const result = await runBuildAgent({
      prompt: "PvP Shadowcast Medium build with high posture and Ghost",
      constraints: {
        ...DEFAULT_FILTER_CONSTRAINTS,
        bannedOathIds: ["contractor"],
        lockedPrimaryAttunement: "SDW",
      },
      strategistOverride: mockStrategist,
      onProgress: (evt) => progressSteps.push(evt.step),
    });

    expect(result.attemptsUsed).toBe(2);
    expect(result.solver.valid).toBe(true);
    expect(result.solver.pointsUsed).toBeLessThanOrEqual(330);
    expect(result.build.oathId).toBe("dawnwalker");
    expect(result.blueprint.wikiCitations.length).toBeGreaterThan(0);
    expect(result.blueprint.wikiCitations[0].url).toContain("deepwoken.fandom.com");
    expect(progressSteps).toContain("Auto-Fixing Conflicts");
    expect(receivedErrorsPerAttempt[0]).toEqual([]);
    expect(receivedErrorsPerAttempt[1]).toContain("BANNED_OATH");
    expect(receivedErrorsPerAttempt[1]).toContain("BUDGET_EXCEEDED");
  });
});
