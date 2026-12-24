import { ALL_STATS, BuildInput, GameDatabase, SolverResult, STAT_LABELS } from "./types";

/**
 * Encodes a BuildInput into a compact URL-safe base64 string (omitting zero stats to stay short).
 */
export function encodeBuildToQuery(build: BuildInput): string {
  const compactPre: Record<string, number> = {};
  const compactPost: Record<string, number> = {};
  const compactMastery: Record<string, number> = {};

  for (const key of ALL_STATS) {
    if ((build.preShrineInvested[key] ?? 0) !== 0) compactPre[key] = build.preShrineInvested[key]!;
    if ((build.postShrineInvested[key] ?? 0) !== 0) compactPost[key] = build.postShrineInvested[key]!;
    if ((build.shrineOfMasteryAdjustments?.[key] ?? 0) !== 0) {
      compactMastery[key] = build.shrineOfMasteryAdjustments![key]!;
    }
  }

  const compact = {
    t: build.title,
    f: build.focus,
    r: build.raceId,
    o: build.originId,
    w: build.weaponId,
    oa: build.oathId,
    op: build.oathTakenPreShrine ? 1 : 0,
    a: build.attunements,
    m: build.murmurId,
    b: build.bellId,
    e: build.enchantId,
    of: build.outfitId,
    bn: build.boonIds,
    fl: build.flawIds,
    tr: build.traits,
    s: build.useShrineOfOrder ? 1 : 0,
    pre: compactPre,
    post: compactPost,
    mas: compactMastery,
    pt: build.preShrineTalentIds,
    ft: build.postShrineTalentIds,
    ma: build.mantraIds,
  };

  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  let base64: string;
  if (typeof btoa === "function") {
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    base64 = btoa(binary);
  } else {
    base64 = Buffer.from(bytes).toString("base64");
  }
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/**
 * Decodes a compact URL-safe query string back into a BuildInput.
 */
export function decodeBuildFromQuery(encoded: string): BuildInput | null {
  try {
    const standardBase64 =
      encoded.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((encoded.length + 3) % 4);
    let json: string;
    if (typeof atob === "function") {
      const binary = atob(standardBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      json = new TextDecoder().decode(bytes);
    } else {
      json = Buffer.from(standardBase64, "base64").toString("utf8");
    }

    const c = JSON.parse(json);
    if (!c || typeof c !== "object" || !c.w || !c.r) return null;
    return {
      title: c.t || "Imported Deepwoken Build",
      focus: c.f || "PvP",
      raceId: c.r,
      originId: c.o || "castaway",
      weaponId: c.w,
      oathId: c.oa || "oathless",
      oathTakenPreShrine: Boolean(c.op),
      attunements: Array.isArray(c.a) ? c.a : [],
      murmurId: c.m || "ardour",
      bellId: c.b || "sacred-field",
      enchantId: c.e || "detonation",
      outfitId: typeof c.of === "string" ? c.of : "black-diver",
      boonIds: Array.isArray(c.bn) ? c.bn : ["steadfast", "autodidact"],
      flawIds: Array.isArray(c.fl) ? c.fl : ["simple", "vegetarian"],
      traits: c.tr && typeof c.tr === "object" ? c.tr : { vitality: 6, erudition: 2, proficiency: 2, songchant: 2 },
      useShrineOfOrder: Boolean(c.s),
      preShrineInvested: c.pre || {},
      postShrineInvested: c.post || {},
      shrineOfMasteryAdjustments: c.mas || {},
      preShrineTalentIds: Array.isArray(c.pt) ? c.pt : [],
      postShrineTalentIds: Array.isArray(c.ft) ? c.ft : [],
      mantraIds: Array.isArray(c.ma) ? c.ma : [],
    };
  } catch {
    return null;
  }
}

/**
 * Formats a clean copyable plain-text build summary suitable for Discord/Reddit sharing.
 */
export function formatPlainTextBuildSummary(
  build: BuildInput,
  solver: SolverResult,
  db: GameDatabase
): string {
  const race = db.races.find((r) => r.id === build.raceId)?.name ?? build.raceId;
  const origin = db.origins.find((o) => o.id === build.originId)?.name ?? build.originId;
  const weapon = db.weapons.find((w) => w.id === build.weaponId)?.name ?? build.weaponId;
  const oath = db.oaths.find((o) => o.id === build.oathId)?.name ?? build.oathId;
  const murmur = db.murmurs.find((m) => m.id === build.murmurId)?.name ?? build.murmurId;
  const bell = db.bells.find((b) => b.id === build.bellId)?.name ?? build.bellId;
  const enchant = db.enchants.find((e) => e.id === build.enchantId)?.name ?? build.enchantId;

  const lines: string[] = [
    `=== ${build.title.toUpperCase()} (${build.focus}) ===`,
    `Aspect: ${race} | Origin: ${origin} | Oath: ${oath}`,
    `Weapon: ${weapon} (${enchant}) | Bell: ${bell} | Murmur: ${murmur}`,
    `Power: ${solver.finalPower} | Points: ${solver.pointsUsed}/${solver.maxBudget} | Shrine of Order: ${
      build.useShrineOfOrder ? `Yes (Power ${solver.powerAtShrine})` : "No"
    }`,
    "",
    "--- ATTRIBUTES (Pre -> Post) ---",
  ];

  for (const stat of ALL_STATS) {
    const pre = solver.preShrineStats[stat];
    const post = solver.postShrineStats[stat];
    if (pre > 0 || post > 0) {
      const delta = post - pre;
      const deltaStr = delta === 0 ? "" : delta > 0 ? ` (+${delta})` : ` (${delta})`;
      lines.push(`${STAT_LABELS[stat].padEnd(13)} ${String(pre).padStart(3)} -> ${String(post).padStart(3)}${deltaStr}`);
    }
  }

  const preTalents = build.preShrineTalentIds
    .map((id) => db.talents.find((t) => t.id === id)?.name ?? id)
    .join(", ");
  const postTalents = build.postShrineTalentIds
    .map((id) => db.talents.find((t) => t.id === id)?.name ?? id)
    .join(", ");
  const mantras = build.mantraIds
    .map((id) => db.mantras.find((m) => m.id === id)?.name ?? id)
    .join(", ");

  lines.push("", `Pre-Shrine Talents: ${preTalents || "None"}`);
  lines.push(`Post-Shrine Talents: ${postTalents || "None"}`);
  lines.push(`Mantras: ${mantras || "None"}`);
  lines.push(`Validation: ${solver.valid ? "LEGAL (100% Verified)" : `INVALID (${solver.errors.length} errors)`}`);
  return lines.join("\n");
}
