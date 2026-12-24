import {
  BuildFocus,
  FilterConstraints,
  MetaBuildReference,
  VerifiedMetaBuild,
} from "@deepwoken/shared";

/**
 * Layer B — Meta-Build Few-Shot RAG Retriever:
 * Ranks active (last 30 days) verified builds by archetype match (PvP/PvE focus, Oath,
 * Weapon, Attunements, prompt keywords) weighted by creator trust & recency.
 */
export function retrieveSimilarMetaBuilds(params: {
  prompt: string;
  constraints?: Partial<FilterConstraints>;
  builds: VerifiedMetaBuild[];
  limit?: number;
}): Array<{ build: VerifiedMetaBuild; reference: MetaBuildReference }> {
  const limit = params.limit ?? 4;
  const q = params.prompt.toLowerCase();
  const c = params.constraints;
  const cutoffMs = Date.now() - 30 * 24 * 60 * 60 * 1000;

  const active = params.builds.filter((b) => {
    if (b.stale) return false;
    const ms = new Date(b.publishedAt).getTime();
    return !Number.isFinite(ms) || ms >= cutoffMs;
  });

  // Detect inferred focus from prompt if not locked
  let desiredFocus: BuildFocus | undefined = c?.focus;
  if (q.includes("pve") || q.includes("diluvian") || q.includes("layer 2") || q.includes("ethiron") || q.includes("hellmode")) {
    desiredFocus = "PvE";
  } else if (q.includes("pvp") || q.includes("chime") || q.includes("gank") || q.includes("bossraid")) {
    desiredFocus = "PvP";
  }

  const scored = active.map((build) => {
    let score = build.trustWeight * 1.2;

    if (desiredFocus && build.category === desiredFocus) score += 4.5;
    else if (build.category === "Hybrid") score += 1.5;

    if (c?.lockedOathId && build.oath === c.lockedOathId) score += 6.0;
    if (c?.lockedWeaponId && build.weapon === c.lockedWeaponId) score += 7.0;
    if (c?.lockedPrimaryAttunement) {
      if (c.lockedPrimaryAttunement === "Attunementless" && build.attunements.length === 0) {
        score += 5.0;
      } else if (c.lockedPrimaryAttunement !== "Attunementless" && build.attunements.includes(c.lockedPrimaryAttunement)) {
        score += 5.5;
      }
    }

    // Penalize banned oaths/weapons so reference blueprints respect user constraints
    if (c?.bannedOathIds?.includes(build.oath)) score -= 8.0;
    if (c?.bannedWeaponIds?.includes(build.weapon)) score -= 8.0;

    // Keyword overlap against title, oath, weapon, tags, notes
    const hay = `${build.title} ${build.oath} ${build.weapon} ${build.attunements.join(" ")} ${build.tags.join(" ")} ${build.notes ?? ""}`.toLowerCase();
    const tokens = q
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3);

    for (const tok of tokens) {
      if (hay.includes(tok)) score += 1.4;
    }

    // Mild recency bonus within the 30-day window
    const ageDays = Math.max(0, (Date.now() - new Date(build.publishedAt).getTime()) / (1000 * 60 * 60 * 24));
    score += Math.max(0, (30 - ageDays) / 30) * 1.0;

    const reference: MetaBuildReference = {
      buildId: build.buildId,
      title: build.title,
      source: build.source,
      creatorOrServer: build.creatorOrServer,
      sourceUrl: build.sourceUrl,
      builderUrl: build.builderUrl,
      publishedAt: build.publishedAt,
      category: build.category,
      oath: build.oath,
      weapon: build.weapon,
      attunements: build.attunements,
      similarityScore: Number(score.toFixed(2)),
    };

    return { build, reference, score };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ build, reference }) => ({ build, reference }));
}
