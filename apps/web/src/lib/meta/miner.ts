import {
  BuildFocus,
  CORE_STATS,
  GameDatabase,
  MetaBuildSource,
  MetaIntelligenceReport,
  MinedStatCore,
  PartialStatMap,
  StatKey,
  Talent,
  TalentPickRateStat,
  TalentPickTier,
  VerifiedMetaBuild,
} from "@deepwoken/shared";

function buildMeetsTalentReqs(build: VerifiedMetaBuild, talent: Talent): boolean {
  if (talent.oathReq && build.oath !== talent.oathReq) return false;
  const reqEntries = Object.entries(talent.statReqs) as [StatKey, number][];
  if (reqEntries.length === 0) return true;

  const metPre = reqEntries.every(([k, req]) => (build.preShrineStats[k] ?? 0) >= req);
  const metPost = reqEntries.every(([k, req]) => (build.postShrineStats[k] ?? 0) >= req);
  return metPre || metPost;
}

function assignTier(conditionalPickRate: number, eligibleCount: number): TalentPickTier {
  if (eligibleCount === 0 || conditionalPickRate === 0) return "Filler / Avoid";
  if (conditionalPickRate >= 0.45) return "S-Tier / Core";
  if (conditionalPickRate >= 0.15) return "Strong Synergy";
  if (conditionalPickRate >= 0.05) return "Situational";
  return "Filler / Avoid";
}

function mineTalentPickRatesForFocus(
  activeBuilds: VerifiedMetaBuild[],
  db: GameDatabase,
  focus: "PvP" | "PvE"
): TalentPickRateStat[] {
  const scoped = activeBuilds.filter((b) => b.category === focus || b.category === "Hybrid");
  const totalWeight = scoped.reduce((acc, b) => acc + b.trustWeight, 0);

  const stats: TalentPickRateStat[] = db.talents.map((talent) => {
    let eligibleWeight = 0;
    let pickedWeight = 0;
    let eligibleCount = 0;
    let pickedCount = 0;

    for (const build of scoped) {
      const picked = build.talents.includes(talent.id);
      const eligible = picked || buildMeetsTalentReqs(build, talent);
      if (eligible) {
        eligibleWeight += build.trustWeight;
        eligibleCount++;
      }
      if (picked) {
        pickedWeight += build.trustWeight;
        pickedCount++;
      }
    }

    const overallPickRate = totalWeight > 0 ? pickedWeight / totalWeight : 0;
    const conditionalPickRate = eligibleWeight > 0 ? pickedWeight / eligibleWeight : 0;
    const tier = assignTier(conditionalPickRate, eligibleCount);

    return {
      talentId: talent.id,
      talentName: talent.name,
      category: talent.category,
      rarity: talent.rarity,
      overallPickRate: Number(overallPickRate.toFixed(3)),
      conditionalPickRate: Number(conditionalPickRate.toFixed(3)),
      eligibleWeight: Number(eligibleWeight.toFixed(2)),
      pickedWeight: Number(pickedWeight.toFixed(2)),
      pickedCount,
      eligibleCount,
      tier,
    };
  });

  return stats.sort((a, b) => {
    if (b.conditionalPickRate !== a.conditionalPickRate) {
      return b.conditionalPickRate - a.conditionalPickRate;
    }
    return b.pickedWeight - a.pickedWeight;
  });
}

function roundToNearest5(n: number): number {
  return Math.round(n / 5) * 5;
}

/**
 * Dynamically clusters frequent Pre-Shrine core stat packages appearing in verified 30-day builds.
 */
function minePreShrineStatCores(activeBuilds: VerifiedMetaBuild[]): MinedStatCore[] {
  const clusters = new Map<
    string,
    {
      focus: BuildFocus;
      preCore: PartialStatMap;
      postAccum: Record<string, number>;
      count: number;
      weightedScore: number;
      buildIds: string[];
      oaths: Set<string>;
      talentFreq: Map<string, number>;
    }
  >();

  for (const build of activeBuilds) {
    if (!build.useShrineOfOrder) continue;

    // Extract significant Pre-Shrine core stats (>= 20) bucketed to nearest 5 for clustering
    const signatureParts: string[] = [];
    const preCore: PartialStatMap = {};
    for (const stat of CORE_STATS) {
      const val = build.preShrineStats[stat] ?? 0;
      if (val >= 20) {
        const bucket = roundToNearest5(val);
        preCore[stat] = bucket;
        signatureParts.push(`${bucket}${stat}`);
      }
    }
    if (signatureParts.length === 0) continue;

    const focusBucket: BuildFocus = build.category === "Hybrid" ? "PvP" : build.category;
    const key = `${focusBucket}::${signatureParts.join("-")}`;

    let entry = clusters.get(key);
    if (!entry) {
      entry = {
        focus: focusBucket,
        preCore,
        postAccum: {},
        count: 0,
        weightedScore: 0,
        buildIds: [],
        oaths: new Set(),
        talentFreq: new Map(),
      };
      clusters.set(key, entry);
    }

    entry.count++;
    entry.weightedScore += build.trustWeight;
    entry.buildIds.push(build.buildId);
    entry.oaths.add(build.oath);
    for (const [s, v] of Object.entries(build.postShrineStats)) {
      if (v >= 20) entry.postAccum[s] = (entry.postAccum[s] ?? 0) + v;
    }
    for (const tid of build.preShrineTalents) {
      entry.talentFreq.set(tid, (entry.talentFreq.get(tid) ?? 0) + 1);
    }
  }

  return Array.from(clusters.entries())
    .map(([id, data]) => {
      const typicalPost: PartialStatMap = {};
      for (const [s, total] of Object.entries(data.postAccum)) {
        const avg = Math.round(total / data.count);
        if (avg >= 25) typicalPost[s as StatKey] = avg;
      }
      const label = Object.entries(data.preCore)
        .map(([k, v]) => `${v} ${k}`)
        .join(" / ");
      const commonTalents = Array.from(data.talentFreq.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([tid]) => tid);

      return {
        id,
        label: `${data.focus} Core: ${label}`,
        focus: data.focus,
        preShrineCore: data.preCore,
        typicalPostShrine: typicalPost,
        frequency: data.count,
        weightedScore: Number(data.weightedScore.toFixed(2)),
        sampleBuildIds: data.buildIds,
        commonOaths: Array.from(data.oaths),
        commonTalents,
      };
    })
    .sort((a, b) => b.weightedScore - a.weightedScore)
    .slice(0, 12);
}

/**
 * Pure data-driven Meta Intelligence Miner (Layer A):
 * Computes weighted PvP & PvE talent pick-rate tiers and Pre-Shrine stat cores
 * strictly from non-stale verified builds within the rolling 30-day window.
 */
export function mineMetaIntelligence(
  builds: VerifiedMetaBuild[],
  db: GameDatabase,
  windowDays = 30
): MetaIntelligenceReport {
  const cutoffMs = Date.now() - windowDays * 24 * 60 * 60 * 1000;
  const activeBuilds: VerifiedMetaBuild[] = [];
  let staleCount = 0;

  const sourceBreakdown: Record<MetaBuildSource, number> = {
    youtube: 0,
    discord_feed: 0,
    discord_inbox: 0,
    reddit: 0,
    community_paste: 0,
  };
  const focusBreakdown: Record<BuildFocus, number> = {
    PvP: 0,
    PvE: 0,
    Hybrid: 0,
  };

  for (const b of builds) {
    const pubMs = new Date(b.publishedAt).getTime();
    const isStale = b.stale || (Number.isFinite(pubMs) && pubMs < cutoffMs);
    if (isStale) {
      staleCount++;
    } else {
      activeBuilds.push(b);
      sourceBreakdown[b.source] = (sourceBreakdown[b.source] ?? 0) + 1;
      focusBreakdown[b.category] = (focusBreakdown[b.category] ?? 0) + 1;
    }
  }

  const pvpTalentTiers = mineTalentPickRatesForFocus(activeBuilds, db, "PvP");
  const pveTalentTiers = mineTalentPickRatesForFocus(activeBuilds, db, "PvE");
  const statCores = minePreShrineStatCores(activeBuilds);

  return {
    computedAt: new Date().toISOString(),
    windowDays,
    totalVerifiedBuilds: builds.length,
    active30DayBuilds: activeBuilds.length,
    staleBuilds: staleCount,
    sourceBreakdown,
    focusBreakdown,
    pvpTalentTiers,
    pveTalentTiers,
    statCores,
  };
}

export function getMetaStatCoresFromReport(
  report: MetaIntelligenceReport,
  focus?: BuildFocus
): MinedStatCore[] {
  if (!focus || focus === "Hybrid") return report.statCores;
  const matching = report.statCores.filter((c) => c.focus === focus);
  return matching.length > 0 ? matching : report.statCores;
}
