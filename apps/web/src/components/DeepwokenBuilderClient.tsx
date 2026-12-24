"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Shield,
  Sparkles,
  Swords,
} from "lucide-react";
import {
  ALL_STATS,
  ATTUNEMENT_STATS,
  AttunementStatKey,
  BuildInput,
  CORE_STATS,
  DEFAULT_TRAITS,
  Mantra,
  MetaIntelligenceReport,
  STAT_LABELS,
  StatKey,
  TalentRarity,
  Traits,
  WEAPON_STATS,
  decodeBuildFromQuery,
  encodeBuildToQuery,
  formatPlainTextBuildSummary,
} from "@deepwoken/shared";
import { useBuilderSession } from "./BuilderSessionContext";

interface DeepwokenBuilderClientProps {
  intelligence: MetaIntelligenceReport;
}

type WorkspaceTab = "talents" | "mantras" | "weapons" | "summary";
type RarityFilter = "All" | TalentRarity;

const RARITY_BADGE: Record<TalentRarity, string> = {
  Common: "border-[#48524b] bg-[#212824] text-[#e8e1cf]",
  Rare: "border-[#9e9376] bg-[#282419] text-[#e8d9b5]",
  Advanced: "border-[#a66c3b] bg-[#291e16] text-[#ecc49e]",
  Oath: "border-[#5a9e96] bg-[#182927] text-[#a6dfd8]",
  Attunement: "border-[#557e96] bg-[#182329] text-[#b4d6e8]",
  Quest: "border-[#7d6896] bg-[#221c29] text-[#d5c6e8]",
};

export function DeepwokenBuilderClient({ intelligence }: DeepwokenBuilderClientProps) {
  const searchParams = useSearchParams();
  const { db, build, setBuild, solver, setShareOpen } = useBuilderSession();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>("talents");
  const [statEditPhase, setStatEditPhase] = useState<"pre" | "post">("post");
  const [showMastery, setShowMastery] = useState(false);
  const [showBoonsFlaws, setShowBoonsFlaws] = useState(false);

  // Talents filter state
  const [talentQuery, setTalentQuery] = useState("");
  const [rarityFilter, setRarityFilter] = useState<RarityFilter>("All");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [talentTargetPhase, setTalentTargetPhase] = useState<"pre" | "post">("post");

  // Mantras filter state
  const [mantraAttFilter, setMantraAttFilter] = useState<string>("All");

  // Summary copy feedback
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Load from ?build=<compactToken> or ?id=<deepwokenCoId> on arrival
  useEffect(() => {
    const token = searchParams.get("build");
    if (token) {
      const decoded = decodeBuildFromQuery(token);
      if (decoded) {
        setBuild(decoded);
        return;
      }
    }
    const idParam = searchParams.get("id");
    if (idParam) {
      fetch(`/api/deepwoken/import?id=${encodeURIComponent(idParam)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { build?: BuildInput } | null) => {
          if (data?.build) setBuild(data.build);
        })
        .catch(() => {});
    }
  }, [searchParams, setBuild]);

  const activeTraits: Traits = build.traits ?? DEFAULT_TRAITS;
  const traitTotal =
    activeTraits.vitality +
    activeTraits.erudition +
    activeTraits.proficiency +
    activeTraits.songchant;

  const selectedWeapon = db.weapons.find((w) => w.id === build.weaponId);
  const selectedOath = db.oaths.find((o) => o.id === build.oathId);
  const selectedRace = db.races.find((r) => r.id === build.raceId);
  const selectedOrigin = db.origins.find((o) => o.id === build.originId);
  const selectedOutfit = db.outfits?.find((o) => o.id === build.outfitId) ?? db.outfits?.[0];
  const selectedBell = db.bells.find((b) => b.id === build.bellId);
  const selectedMurmur = db.murmurs.find((m) => m.id === build.murmurId);
  const selectedEnchant = db.enchants.find((e) => e.id === build.enchantId);

  const tierByTalentId = useMemo(() => {
    const tiers = build.focus === "PvE" ? intelligence.pveTalentTiers : intelligence.pvpTalentTiers;
    const map = new Map<string, { tier: string; rate: number }>();
    for (const t of tiers) {
      map.set(t.talentId, { tier: t.tier, rate: t.conditionalPickRate });
    }
    return map;
  }, [build.focus, intelligence]);

  const allSelectedTalentIds = useMemo(
    () => new Set([...build.preShrineTalentIds, ...build.postShrineTalentIds]),
    [build.preShrineTalentIds, build.postShrineTalentIds]
  );

  function updateStat(stat: StatKey, nextVal: number) {
    const phase = build.useShrineOfOrder ? statEditPhase : "pre";
    const clamped = Math.max(0, Math.min(100, Math.trunc(nextVal)));

    setBuild((prev) => {
      const nextPre = { ...prev.preShrineInvested };
      const nextPost = { ...prev.postShrineInvested };
      if (phase === "pre") {
        nextPre[stat] = clamped;
      } else {
        nextPost[stat] = clamped;
      }

      // Auto-sync active attunements list when attunement stats are adjusted
      const nextAtts = ATTUNEMENT_STATS.filter(
        (a) => (nextPre[a] ?? 0) > 0 || (nextPost[a] ?? 0) > 0
      );

      return {
        ...prev,
        attunements: nextAtts,
        preShrineInvested: nextPre,
        postShrineInvested: nextPost,
      };
    });
  }

  function nudgeStat(stat: StatKey, delta: number) {
    const phase = build.useShrineOfOrder ? statEditPhase : "pre";
    const current =
      phase === "pre"
        ? build.preShrineInvested[stat] ?? 0
        : build.postShrineInvested[stat] ?? 0;
    updateStat(stat, current + delta);
  }

  function setMastery(stat: StatKey, delta: number) {
    setBuild((prev) => ({
      ...prev,
      shrineOfMasteryAdjustments: {
        ...(prev.shrineOfMasteryAdjustments ?? {}),
        [stat]: Math.max(-3, Math.min(0, Math.trunc(delta))),
      },
    }));
  }

  function toggleShrineOfOrder() {
    setBuild((prev) => {
      const nextUse = !prev.useShrineOfOrder;
      return { ...prev, useShrineOfOrder: nextUse };
    });
    if (!build.useShrineOfOrder) {
      setStatEditPhase("post");
    } else {
      setStatEditPhase("pre");
    }
  }

  function updateTrait(key: keyof Traits, delta: number) {
    setBuild((prev) => {
      const curr = prev.traits ?? { ...DEFAULT_TRAITS };
      const total = curr.vitality + curr.erudition + curr.proficiency + curr.songchant;
      const nextVal = curr[key] + delta;
      if (nextVal < 0 || nextVal > 6) return prev;
      if (delta > 0 && total >= 12) return prev;
      return { ...prev, traits: { ...curr, [key]: nextVal } };
    });
  }

  function toggleBoonOrFlaw(kind: "boonIds" | "flawIds", id: string) {
    setBuild((prev) => {
      const curr = prev[kind] ?? [];
      if (curr.includes(id)) {
        return { ...prev, [kind]: curr.filter((x) => x !== id) };
      }
      if (curr.length >= 2) return prev;
      return { ...prev, [kind]: [...curr, id] };
    });
  }

  function toggleTalent(tid: string) {
    const targetKey =
      build.useShrineOfOrder && talentTargetPhase === "pre"
        ? "preShrineTalentIds"
        : "postShrineTalentIds";
    const otherKey = targetKey === "preShrineTalentIds" ? "postShrineTalentIds" : "preShrineTalentIds";

    setBuild((prev) => {
      if (prev.preShrineTalentIds.includes(tid) || prev.postShrineTalentIds.includes(tid)) {
        return {
          ...prev,
          preShrineTalentIds: prev.preShrineTalentIds.filter((x) => x !== tid),
          postShrineTalentIds: prev.postShrineTalentIds.filter((x) => x !== tid),
        };
      }
      const talent = db.talents.find((t) => t.id === tid);
      const selected = new Set([...prev.preShrineTalentIds, ...prev.postShrineTalentIds]);
      if (talent?.mutuallyExclusiveWith?.some((ex) => selected.has(ex))) {
        return prev;
      }
      return {
        ...prev,
        [targetKey]: [...prev[targetKey], tid],
        [otherKey]: prev[otherKey].filter((x) => x !== tid),
      };
    });
  }

  function toggleMantra(mid: string) {
    setBuild((prev) => ({
      ...prev,
      mantraIds: prev.mantraIds.includes(mid)
        ? prev.mantraIds.filter((x) => x !== mid)
        : [...prev.mantraIds, mid],
    }));
  }

  const statCheckMap = build.useShrineOfOrder && talentTargetPhase === "pre"
    ? solver.preShrineStats
    : solver.postShrineStats;

  const filteredTalents = useMemo(() => {
    const q = talentQuery.toLowerCase().trim();
    return db.talents.filter((t) => {
      if (rarityFilter !== "All" && t.rarity !== rarityFilter) return false;
      if (q && !`${t.name} ${t.category} ${t.description} ${t.tags.join(" ")}`.toLowerCase().includes(q)) {
        return false;
      }
      if (availableOnly) {
        if (t.oathReq && t.oathReq !== build.oathId) return false;
        const met = (Object.entries(t.statReqs) as [StatKey, number][]).every(
          ([k, req]) => statCheckMap[k] >= req
        );
        if (!met) return false;
      }
      return true;
    });
  }, [db.talents, talentQuery, rarityFilter, availableOnly, build.oathId, statCheckMap]);

  const availableTalentsList = filteredTalents.filter((t) => !allSelectedTalentIds.has(t.id));
  const obtainedTalentsList = db.talents.filter((t) => allSelectedTalentIds.has(t.id));

  const mantrasBySlot = useMemo(() => {
    const eligible = db.mantras.filter((m) => {
      if (mantraAttFilter !== "All") {
        if (mantraAttFilter === "Universal") return m.attunement === "Attunementless" || m.attunement === "Oath";
        return m.attunement === mantraAttFilter;
      }
      return true;
    });

    const groups: Array<{ label: string; type: Mantra["type"] | "Wildcard"; items: Mantra[] }> = [
      { label: "Combat Mantras", type: "Combat", items: eligible.filter((m) => m.type === "Combat") },
      { label: "Mobility Mantras", type: "Mobility", items: eligible.filter((m) => m.type === "Mobility") },
      { label: "Support Mantras", type: "Support", items: eligible.filter((m) => m.type === "Support") },
      { label: "Wisp Mantras", type: "Wisp", items: eligible.filter((m) => m.type === "Wisp") },
    ];
    return groups;
  }, [db.mantras, mantraAttFilter]);

  async function copySummary() {
    const text = formatPlainTextBuildSummary(build, solver, db);
    await navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 1600);
  }

  async function copyShareUrl() {
    const token = encodeBuildToQuery(build);
    const url = `${window.location.origin}/?build=${encodeURIComponent(token)}`;
    await navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1600);
  }

  const statGroups: Array<{ title: string; keys: StatKey[] }> = [
    { title: "Base", keys: CORE_STATS },
    { title: "Weapon", keys: WEAPON_STATS },
    { title: "Attunements", keys: ATTUNEMENT_STATS },
  ];

  const derived = solver.derivedStats ?? { hp: 400, ether: 180, sanity: 150, posture: 35, tempo: 124 };

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[364px_minmax(0,1fr)]">
      <h1 className="sr-only">Deepwoken Build Maker</h1>

      {/* =================================================================== */}
      {/* LEFT COLUMN (~364px): Character & Attributes Sheet                  */}
      {/* =================================================================== */}
      <aside className="space-y-2.5">
        {/* Character Selectors (Compact 2-column grid) */}
        <section className="dw-box p-2.5" aria-label="Character Configuration">
          <div className="mb-2 flex items-center justify-between border-b border-[#3a433d] pb-1">
            <span className="font-serif-dw text-[11px] font-bold uppercase tracking-wider text-[#c4b282]">
              Character
            </span>
            <div className="flex items-center gap-1">
              {(["PvP", "PvE", "Hybrid"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setBuild((p) => ({ ...p, focus: f }))}
                  className={`border px-1.5 py-0.5 text-[10px] ${
                    build.focus === f
                      ? "border-[#9e9376] bg-[#2a271c] text-[#e8e1cf]"
                      : "border-[#3c453f] bg-[#131816] text-[#9aa49c]"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">
            <div>
              <label htmlFor="select-race" className="block text-[10px] uppercase tracking-wider text-[#9aa49c]">
                Aspect / Race
              </label>
              <select
                id="select-race"
                value={build.raceId}
                onChange={(e) => setBuild((p) => ({ ...p, raceId: e.target.value }))}
                className="dw-select mt-0.5 w-full px-1.5 py-1 text-[11px]"
              >
                {db.races.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({Object.entries(r.innateStats).map(([k, v]) => `+${v}${k}`).join(" ")})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="select-origin" className="block text-[10px] uppercase tracking-wider text-[#9aa49c]">
                Origin
              </label>
              <select
                id="select-origin"
                value={build.originId}
                onChange={(e) => setBuild((p) => ({ ...p, originId: e.target.value }))}
                className="dw-select mt-0.5 w-full px-1.5 py-1 text-[11px]"
              >
                {db.origins.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="select-oath" className="block text-[10px] uppercase tracking-wider text-[#9aa49c]">
                Oath
              </label>
              <select
                id="select-oath"
                value={build.oathId}
                onChange={(e) => setBuild((p) => ({ ...p, oathId: e.target.value }))}
                className="dw-select mt-0.5 w-full px-1.5 py-1 text-[11px]"
              >
                {db.oaths.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="select-murmur" className="block text-[10px] uppercase tracking-wider text-[#9aa49c]">
                Murmur
              </label>
              <select
                id="select-murmur"
                value={build.murmurId}
                onChange={(e) => setBuild((p) => ({ ...p, murmurId: e.target.value }))}
                className="dw-select mt-0.5 w-full px-1.5 py-1 text-[11px]"
              >
                {db.murmurs.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="select-bell" className="block text-[10px] uppercase tracking-wider text-[#9aa49c]">
                Bell / Resonance
              </label>
              <select
                id="select-bell"
                value={build.bellId}
                onChange={(e) => setBuild((p) => ({ ...p, bellId: e.target.value }))}
                className="dw-select mt-0.5 w-full px-1.5 py-1 text-[11px]"
              >
                {db.bells.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="select-outfit" className="block text-[10px] uppercase tracking-wider text-[#9aa49c]">
                Outfit
              </label>
              <select
                id="select-outfit"
                value={build.outfitId ?? db.outfits?.[0]?.id ?? "black-diver"}
                onChange={(e) => setBuild((p) => ({ ...p, outfitId: e.target.value }))}
                className="dw-select mt-0.5 w-full px-1.5 py-1 text-[11px]"
              >
                {(db.outfits ?? []).map((of) => (
                  <option key={of.id} value={of.id}>
                    {of.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="select-weapon" className="block text-[10px] uppercase tracking-wider text-[#9aa49c]">
                Weapon
              </label>
              <select
                id="select-weapon"
                value={build.weaponId}
                onChange={(e) => setBuild((p) => ({ ...p, weaponId: e.target.value }))}
                className="dw-select mt-0.5 w-full px-1.5 py-1 text-[11px]"
              >
                {db.weapons.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.weaponClass[0]})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="select-enchant" className="block text-[10px] uppercase tracking-wider text-[#9aa49c]">
                Enchant
              </label>
              <select
                id="select-enchant"
                value={build.enchantId}
                onChange={(e) => setBuild((p) => ({ ...p, enchantId: e.target.value }))}
                className="dw-select mt-0.5 w-full px-1.5 py-1 text-[11px]"
              >
                {db.enchants.map((en) => (
                  <option key={en.id} value={en.id}>
                    {en.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Traits Strip (Vitality, Erudition, Proficiency, Songchant — max 12, max 6 each) */}
          <div className="mt-2.5 border-t border-[#3a433d] pt-2">
            <div className="mb-1 flex items-center justify-between text-[10px]">
              <span className="uppercase tracking-wider text-[#9aa49c]">Traits</span>
              <span className="font-mono-dw text-[#c4b282]">{traitTotal} / 12</span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  ["vitality", "VIT"],
                  ["erudition", "ERU"],
                  ["proficiency", "PRO"],
                  ["songchant", "SNG"],
                ] as const
              ).map(([key, short]) => (
                <div
                  key={key}
                  className="flex items-center justify-between border border-[#3c453f] bg-[#131816] px-1 py-0.5"
                >
                  <button
                    type="button"
                    onClick={() => updateTrait(key, -1)}
                    className="text-[#9aa49c] hover:text-[#e8e1cf]"
                    aria-label={`Decrease ${key}`}
                  >
                    <Minus className="h-2.5 w-2.5" />
                  </button>
                  <div className="text-center leading-none">
                    <div className="text-[9px] text-[#9aa49c]">{short}</div>
                    <div className="font-mono-dw text-[11px] font-bold text-[#e8e1cf]">
                      {activeTraits[key]}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateTrait(key, 1)}
                    className="text-[#9aa49c] hover:text-[#e8e1cf]"
                    aria-label={`Increase ${key}`}
                  >
                    <Plus className="h-2.5 w-2.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Compact Boons & Flaws Accordion */}
          <div className="mt-2 border-t border-[#3a433d] pt-1.5">
            <button
              type="button"
              onClick={() => setShowBoonsFlaws((v) => !v)}
              className="flex w-full items-center justify-between text-[10px] uppercase tracking-wider text-[#9aa49c] hover:text-[#e8e1cf]"
            >
              <span>
                Boons ({build.boonIds?.length ?? 0}/2) &amp; Flaws ({build.flawIds?.length ?? 0}/2)
              </span>
              <span className="text-[#c4b282]">{showBoonsFlaws ? "Hide" : "Edit"}</span>
            </button>
            {showBoonsFlaws && (
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                <div>
                  <div className="mb-1 text-[9px] uppercase text-[#5a9e96]">Boons (max 2)</div>
                  <div className="flex flex-wrap gap-1">
                    {(db.boons ?? []).map((b) => {
                      const active = (build.boonIds ?? []).includes(b.id);
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => toggleBoonOrFlaw("boonIds", b.id)}
                          title={b.effect}
                          className={`border px-1.5 py-0.5 text-[10px] ${
                            active
                              ? "border-[#5a9e96] bg-[#182927] text-[#e8e1cf]"
                              : "border-[#3c453f] bg-[#131816] text-[#9aa49c]"
                          }`}
                        >
                          {b.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <div className="mb-1 text-[9px] uppercase text-[#b55050]">Flaws (max 2)</div>
                  <div className="flex flex-wrap gap-1">
                    {(db.flaws ?? []).map((f) => {
                      const active = (build.flawIds ?? []).includes(f.id);
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => toggleBoonOrFlaw("flawIds", f.id)}
                          title={f.effect}
                          className={`border px-1.5 py-0.5 text-[10px] ${
                            active
                              ? "border-[#b55050] bg-[#2a1717] text-[#e8a4a4]"
                              : "border-[#3c453f] bg-[#131816] text-[#9aa49c]"
                          }`}
                        >
                          {f.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Attributes Box (Base / Weapon / Attunements) + Inline Shrine Bar */}
        <section className="dw-box p-2.5" aria-label="Attributes Sheet">
          <div className="mb-1.5 flex items-center justify-between border-b border-[#3a433d] pb-1">
            <span className="font-serif-dw text-[11px] font-bold uppercase tracking-wider text-[#c4b282]">
              Attributes
            </span>
            <span className="font-mono-dw text-[11px]">
              <span className={solver.pointsUsed > 330 ? "text-[#b55050]" : "text-[#c4b282]"}>
                {solver.pointsUsed}/330
              </span>{" "}
              <span className="text-[#9aa49c]">({solver.pointsRemaining} left)</span>
            </span>
          </div>

          <div className="space-y-2">
            {statGroups.map((group) => (
              <div key={group.title}>
                <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-[#9aa49c]">
                  <span>{group.title}</span>
                  {build.useShrineOfOrder && (
                    <span className="font-mono-dw text-[9px] text-[#5a9e96]">
                      {statEditPhase === "pre" ? "Editing Pre-Shrine" : "Editing Post-Shrine"}
                    </span>
                  )}
                </div>
                <div className="divide-y divide-[#2a322d] border border-[#3c453f] bg-[#161b18]">
                  {group.keys.map((stat) => {
                    const base = solver.baseStats[stat];
                    const preTotal = solver.preShrineStats[stat];
                    const postTotal = solver.postShrineStats[stat];
                    const activePhase = build.useShrineOfOrder ? statEditPhase : "pre";
                    const investedInput =
                      activePhase === "pre"
                        ? build.preShrineInvested[stat] ?? 0
                        : build.postShrineInvested[stat] ?? 0;
                    const masteryVal = build.shrineOfMasteryAdjustments?.[stat] ?? 0;
                    const isAtt = (ATTUNEMENT_STATS as string[]).includes(stat);
                    const shrineChanged = build.useShrineOfOrder && preTotal !== postTotal;

                    return (
                      <div
                        key={stat}
                        className="flex items-center justify-between gap-1.5 px-2 py-1 text-xs hover:bg-[#1f2622]"
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            className={`truncate font-medium ${
                              isAtt && postTotal > 0 ? "text-[#5a9e96]" : "text-[#e8e1cf]"
                            }`}
                          >
                            {STAT_LABELS[stat]}
                          </span>
                          {base > 0 && (
                            <span className="font-mono-dw text-[10px] text-[#9aa49c]">+{base}</span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {/* Pre -> Post Shrine Arrow Readout */}
                          {shrineChanged && (
                            <span className="font-mono-dw inline-flex items-center gap-0.5 text-[10px] text-[#5a9e96]">
                              <span>{preTotal}</span>
                              <ArrowRight className="h-2.5 w-2.5" />
                              <span className="font-bold text-[#c4b282]">{postTotal}</span>
                            </span>
                          )}

                          {/* Optional Shrine of Mastery -3 trimmer */}
                          {showMastery && (
                            <select
                              value={masteryVal}
                              onChange={(e) => setMastery(stat, Number(e.target.value))}
                              className="dw-select font-mono-dw px-1 py-0 text-[10px]"
                              aria-label={`Mastery ${stat}`}
                            >
                              <option value={0}>0</option>
                              <option value={-1}>-1</option>
                              <option value={-2}>-2</option>
                              <option value={-3}>-3</option>
                            </select>
                          )}

                          {/* Compact inline - [number] + control */}
                          <div className="flex items-center border border-[#48524b] bg-[#111513]">
                            <button
                              type="button"
                              onClick={() => nudgeStat(stat, -5)}
                              className="px-1 py-0.5 text-[#9aa49c] hover:bg-[#212824] hover:text-[#e8e1cf]"
                              aria-label={`Decrease ${stat}`}
                            >
                              <Minus className="h-2.5 w-2.5" />
                            </button>
                            <input
                              id={`stat-${activePhase}-${stat}`}
                              type="number"
                              min={0}
                              max={100}
                              value={investedInput}
                              onChange={(e) => updateStat(stat, Number(e.target.value))}
                              aria-label={`${STAT_LABELS[stat]} ${activePhase} investment`}
                              className="font-mono-dw w-8 bg-transparent text-center text-[11px] font-semibold text-[#e8e1cf] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => nudgeStat(stat, 5)}
                              className="px-1 py-0.5 text-[#9aa49c] hover:bg-[#212824] hover:text-[#e8e1cf]"
                              aria-label={`Increase ${stat}`}
                            >
                              <Plus className="h-2.5 w-2.5" />
                            </button>
                          </div>

                          <span className="font-mono-dw w-7 text-right text-xs font-bold text-[#c4b282]">
                            {postTotal}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Inline Shrine Bar directly below Attributes */}
          <div className="mt-2.5 border-t border-[#3a433d] pt-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex flex-1 border border-[#48524b] bg-[#111513]">
                <button
                  type="button"
                  id="shrine-mode-pre-btn"
                  onClick={() => setStatEditPhase("pre")}
                  className={`flex-1 py-1 text-[11px] font-medium ${
                    statEditPhase === "pre" || !build.useShrineOfOrder
                      ? "bg-[#26322f] text-[#e8e1cf]"
                      : "text-[#9aa49c] hover:text-[#e8e1cf]"
                  }`}
                >
                  Pre-Shrine
                </button>
                <button
                  type="button"
                  id="shrine-mode-post-btn"
                  disabled={!build.useShrineOfOrder}
                  onClick={() => setStatEditPhase("post")}
                  className={`flex-1 py-1 text-[11px] font-medium disabled:opacity-40 ${
                    build.useShrineOfOrder && statEditPhase === "post"
                      ? "bg-[#2a271c] text-[#c4b282]"
                      : "text-[#9aa49c] hover:text-[#e8e1cf]"
                  }`}
                >
                  Post-Shrine
                </button>
              </div>

              <button
                type="button"
                id="toggle-shrine-order-btn"
                onClick={toggleShrineOfOrder}
                className={`flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold ${
                  build.useShrineOfOrder ? "dw-btn-teal" : "dw-btn-secondary"
                }`}
              >
                <RefreshCw className="h-3 w-3" />
                <span>{build.useShrineOfOrder ? `Shrine (P${solver.powerAtShrine})` : "Shrine of Order"}</span>
              </button>

              <button
                type="button"
                id="toggle-mastery-btn"
                onClick={() => setShowMastery((v) => !v)}
                className={`border px-2 py-1 text-[10px] ${
                  showMastery
                    ? "border-[#9e9376] bg-[#2a271c] text-[#c4b282]"
                    : "border-[#48524b] bg-[#131816] text-[#9aa49c]"
                }`}
                title="Toggle Shrine of Mastery (-3 stat reallocation)"
              >
                Mastery -3
              </button>
            </div>
          </div>
        </section>
      </aside>

      {/* =================================================================== */}
      {/* RIGHT COLUMN (Fluid): Tabbed Build Workspace                        */}
      {/* =================================================================== */}
      <section className="flex min-w-0 flex-col gap-2.5">
        {/* Compact Validation Strip */}
        <div
          id="builder-validation-strip"
          className={`flex flex-wrap items-center justify-between gap-2 border px-3 py-1.5 text-xs ${
            solver.valid
              ? "border-[#48524b] bg-[#18211e] text-[#e8e1cf]"
              : "border-[#b55050] bg-[#291717] text-[#e8b4b4]"
          }`}
        >
          <div className="flex items-center gap-2">
            {solver.valid ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-[#5a9e96]" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5 text-[#b55050]" />
            )}
            <span className="font-medium">
              {solver.valid
                ? `Valid Power ${solver.finalPower} Build • ${solver.pointsUsed}/330 pts`
                : solver.errors[0]?.message}
            </span>
            {!solver.valid && solver.errors.length > 1 && (
              <span className="font-mono-dw text-[11px] text-[#e8a4a4]">
                (+{solver.errors.length - 1} more)
              </span>
            )}
          </div>
          <div className="font-mono-dw flex items-center gap-3 text-[11px] text-[#9aa49c]">
            <span>
              HP <strong className="text-[#e8e1cf]">{derived.hp}</strong>
            </span>
            <span>
              ETH <strong className="text-[#5a9e96]">{derived.ether}</strong>
            </span>
            <span>
              POS <strong className="text-[#c4b282]">{derived.posture}</strong>
            </span>
            <span>
              Talents <strong className="text-[#e8e1cf]">{allSelectedTalentIds.size}</strong>
            </span>
            <span>
              Mantras <strong className="text-[#e8e1cf]">{build.mantraIds.length}</strong>
            </span>
          </div>
        </div>

        {/* Workspace Tab Bar */}
        <div className="dw-box flex flex-1 flex-col">
          <div className="flex flex-wrap items-center justify-between border-b border-[#48524b] bg-[#161b18] px-2 pt-1.5">
            <div className="flex items-center gap-1" role="tablist" aria-label="Builder workspace tabs">
              {(
                [
                  { id: "talents", label: `Talents (${allSelectedTalentIds.size})`, icon: Sparkles },
                  { id: "mantras", label: `Mantras (${build.mantraIds.length})`, icon: Swords },
                  { id: "weapons", label: "Weapons & Stats", icon: Shield },
                  { id: "summary", label: "Summary", icon: Share2 },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    id={`builder-tab-${t.id}`}
                    aria-selected={active}
                    onClick={() => setActiveTab(t.id)}
                    className={`-mb-px flex items-center gap-1.5 border border-b-0 px-3 py-1.5 text-xs font-medium ${
                      active
                        ? "border-[#9e9376] bg-[#1b211e] text-[#c4b282]"
                        : "border-transparent text-[#9aa49c] hover:text-[#e8e1cf]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {activeTab === "talents" && build.useShrineOfOrder && (
              <div className="mb-1 flex items-center gap-1 text-[10px]">
                <span className="text-[#9aa49c]">Add to:</span>
                <button
                  type="button"
                  onClick={() => setTalentTargetPhase("pre")}
                  className={`border px-2 py-0.5 ${
                    talentTargetPhase === "pre"
                      ? "border-[#5a9e96] bg-[#182927] text-[#b7e4de]"
                      : "border-[#3c453f] text-[#9aa49c]"
                  }`}
                >
                  Pre-Shrine
                </button>
                <button
                  type="button"
                  onClick={() => setTalentTargetPhase("post")}
                  className={`border px-2 py-0.5 ${
                    talentTargetPhase === "post"
                      ? "border-[#9e9376] bg-[#2a271c] text-[#c4b282]"
                      : "border-[#3c453f] text-[#9aa49c]"
                  }`}
                >
                  Post-Shrine
                </button>
              </div>
            )}
          </div>

          {/* --------------------------------------------------------------- */}
          {/* TAB 1: TALENTS (Split Available vs Obtained)                    */}
          {/* --------------------------------------------------------------- */}
          {activeTab === "talents" && (
            <div className="flex flex-1 flex-col p-3">
              {/* Filter Bar */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#9aa49c]" />
                  <input
                    id="talent-search-input"
                    type="text"
                    value={talentQuery}
                    onChange={(e) => setTalentQuery(e.target.value)}
                    placeholder="Search talents by name, stat, or tag..."
                    className="dw-input w-full py-1 pl-8 pr-2.5 text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {(["All", "Common", "Rare", "Advanced", "Oath", "Attunement", "Quest"] as RarityFilter[]).map(
                    (r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRarityFilter(r)}
                        className={`border px-2 py-1 text-[10px] ${
                          rarityFilter === r
                            ? "border-[#9e9376] bg-[#2a271c] text-[#e8e1cf]"
                            : "border-[#3c453f] bg-[#131816] text-[#9aa49c] hover:text-[#e8e1cf]"
                        }`}
                      >
                        {r}
                      </button>
                    )
                  )}
                </div>

                <label className="flex cursor-pointer items-center gap-1.5 border border-[#48524b] bg-[#131816] px-2 py-1 text-[11px] text-[#e8e1cf]">
                  <input
                    id="available-only-toggle"
                    type="checkbox"
                    checked={availableOnly}
                    onChange={(e) => setAvailableOnly(e.target.checked)}
                    className="accent-[#5a9e96]"
                  />
                  <span>Available Only</span>
                </label>
              </div>

              {/* Split Columns: Available Talents vs Obtained Talents */}
              <div className="mt-3 grid flex-1 grid-cols-1 gap-3 xl:grid-cols-2">
                {/* Available Talents */}
                <div className="flex flex-col border border-[#3c453f] bg-[#151a18]">
                  <div className="flex items-center justify-between border-b border-[#3c453f] bg-[#1b211e] px-2.5 py-1.5 text-[11px]">
                    <span className="font-serif-dw font-bold uppercase text-[#c4b282]">
                      Available Talents ({availableTalentsList.length})
                    </span>
                    <span className="text-[10px] text-[#9aa49c]">Click to obtain</span>
                  </div>
                  <div className="max-h-[540px] divide-y divide-[#242c27] overflow-y-auto">
                    {availableTalentsList.map((talent) => {
                      const reqs = Object.entries(talent.statReqs) as [StatKey, number][];
                      const metReqs =
                        (!talent.oathReq || talent.oathReq === build.oathId) &&
                        reqs.every(([k, req]) => statCheckMap[k] >= req);
                      const exclusiveConflict = talent.mutuallyExclusiveWith?.find((ex) =>
                        allSelectedTalentIds.has(ex)
                      );
                      const metaInfo = tierByTalentId.get(talent.id);

                      return (
                        <button
                          key={talent.id}
                          type="button"
                          disabled={Boolean(exclusiveConflict)}
                          onClick={() => toggleTalent(talent.id)}
                          className={`w-full px-2.5 py-2 text-left transition-colors ${
                            exclusiveConflict
                              ? "cursor-not-allowed bg-[#211515]/60 opacity-55"
                              : "hover:bg-[#1f2622]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-[#e8e1cf]">{talent.name}</span>
                              <span className={`border px-1 py-0 text-[9px] uppercase ${RARITY_BADGE[talent.rarity]}`}>
                                {talent.rarity}
                              </span>
                              {metaInfo && metaInfo.tier === "S-Tier / Core" && (
                                <span className="font-mono-dw border border-[#5a9e96]/70 bg-[#182927] px-1 text-[9px] text-[#8fd4cc]">
                                  S-Tier {Math.round(metaInfo.rate * 100)}%
                                </span>
                              )}
                            </div>
                            <span className="font-mono-dw text-[10px]">
                              {reqs.length === 0 ? (
                                <span className="text-[#9aa49c]">Oath</span>
                              ) : (
                                reqs.map(([k, v], idx) => (
                                  <span
                                    key={k}
                                    className={
                                      statCheckMap[k] >= v ? "text-[#5a9e96]" : "text-[#b55050]"
                                    }
                                  >
                                    {idx > 0 ? ", " : ""}
                                    {v} {k}
                                  </span>
                                ))
                              )}
                            </span>
                          </div>
                          <p className="mt-0.5 line-clamp-1 text-[11px] text-[#9aa49c]">
                            {talent.description}
                          </p>
                          {(exclusiveConflict || !metReqs || talent.nerfedOnStatDrop) && (
                            <div className="mt-1 flex flex-wrap gap-2 text-[10px]">
                              {exclusiveConflict && (
                                <span className="text-[#b55050]">
                                  Conflicts with {db.talents.find((x) => x.id === exclusiveConflict)?.name}
                                </span>
                              )}
                              {talent.nerfedOnStatDrop && (
                                <span className="text-[#c4b282]">Scaling (prefer Post-Shrine)</span>
                              )}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Obtained Talents */}
                <div className="flex flex-col border border-[#3c453f] bg-[#151a18]">
                  <div className="flex items-center justify-between border-b border-[#3c453f] bg-[#1b211e] px-2.5 py-1.5 text-[11px]">
                    <span className="font-serif-dw font-bold uppercase text-[#5a9e96]">
                      Obtained Talents ({obtainedTalentsList.length} / 55 slots)
                    </span>
                    <span className="font-mono-dw text-[10px] text-[#9aa49c]">
                      Pre: {build.preShrineTalentIds.length} | Post: {build.postShrineTalentIds.length}
                    </span>
                  </div>
                  <div className="max-h-[540px] divide-y divide-[#242c27] overflow-y-auto">
                    {obtainedTalentsList.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#9aa49c]">
                        No talents selected yet. Click talents on the left to add them to your hand.
                      </div>
                    ) : (
                      obtainedTalentsList.map((talent) => {
                        const isPre = build.preShrineTalentIds.includes(talent.id);
                        const missing = solver.missingReqs.find(
                          (m) => m.entityType === "talent" && m.entityId === talent.id
                        );
                        return (
                          <button
                            key={talent.id}
                            type="button"
                            onClick={() => toggleTalent(talent.id)}
                            className={`w-full px-2.5 py-2 text-left transition-colors hover:bg-[#231b1b] ${
                              missing ? "bg-[#291717]/70" : ""
                            }`}
                            title="Click to remove talent"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`font-mono-dw border px-1 text-[9px] uppercase ${
                                    isPre
                                      ? "border-[#5a9e96] bg-[#182927] text-[#a6dfd8]"
                                      : "border-[#9e9376] bg-[#282419] text-[#c4b282]"
                                  }`}
                                >
                                  {isPre ? "PRE" : "POST"}
                                </span>
                                <span className="font-semibold text-[#e8e1cf]">{talent.name}</span>
                                <span className={`border px-1 text-[9px] uppercase ${RARITY_BADGE[talent.rarity]}`}>
                                  {talent.rarity}
                                </span>
                              </div>
                              <span className="font-mono-dw text-[10px] text-[#9aa49c]">
                                {Object.entries(talent.statReqs)
                                  .map(([k, v]) => `${v} ${k}`)
                                  .join(", ") || "Oath"}
                              </span>
                            </div>
                            <p className="mt-0.5 line-clamp-1 text-[11px] text-[#9aa49c]">
                              {talent.description}
                            </p>
                            {missing && (
                              <div className="font-mono-dw mt-1 text-[10px] text-[#e89898]">
                                Unmet ({missing.phase}):{" "}
                                {Object.entries(missing.missingStats)
                                  .map(([k, d]) => `need +${d} ${k}`)
                                  .join(", ")}
                                {missing.missingPrerequisites?.length
                                  ? ` | prereq: ${missing.missingPrerequisites.join(", ")}`
                                  : ""}
                              </div>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* --------------------------------------------------------------- */}
          {/* TAB 2: MANTRAS (Combat / Mobility / Support / Wisp + Stars)     */}
          {/* --------------------------------------------------------------- */}
          {activeTab === "mantras" && (
            <div className="p-3">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {["All", "Universal", ...ATTUNEMENT_STATS].map((att) => (
                    <button
                      key={att}
                      type="button"
                      onClick={() => setMantraAttFilter(att)}
                      className={`border px-2 py-0.5 text-[10px] ${
                        mantraAttFilter === att
                          ? "border-[#5a9e96] bg-[#182927] text-[#e8e1cf]"
                          : "border-[#3c453f] bg-[#131816] text-[#9aa49c]"
                      }`}
                    >
                      {att === "All" || att === "Universal" ? att : STAT_LABELS[att as AttunementStatKey]}
                    </button>
                  ))}
                </div>
                <div className="font-mono-dw text-[11px] text-[#c4b282]">
                  Equipped: {build.mantraIds.length} mantras
                </div>
              </div>

              {selectedOath?.forbiddenAttunements && (
                <div className="mb-3 border border-[#b55050] bg-[#291717] px-3 py-2 text-xs text-[#e8b4b4]">
                  {selectedOath.name} forsakes the Song and cannot equip Mantras.
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {mantrasBySlot.map((group) => (
                  <div key={group.label} className="border border-[#3c453f] bg-[#151a18]">
                    <div className="flex items-center justify-between border-b border-[#3c453f] bg-[#1b211e] px-2.5 py-1.5 text-[11px]">
                      <span className="font-serif-dw font-bold uppercase text-[#c4b282]">{group.label}</span>
                      <span className="font-mono-dw text-[10px] text-[#5a9e96]">
                        {group.items.filter((m) => build.mantraIds.includes(m.id)).length} taken
                      </span>
                    </div>
                    <div className="max-h-64 divide-y divide-[#242c27] overflow-y-auto">
                      {group.items.map((m) => {
                        const taken = build.mantraIds.includes(m.id);
                        const met =
                          (!m.oathReq || m.oathReq === build.oathId) &&
                          (Object.entries(m.statReqs) as [StatKey, number][]).every(
                            ([k, req]) => solver.postShrineStats[k] >= req
                          );
                        return (
                          <button
                            key={m.id}
                            type="button"
                            disabled={Boolean(selectedOath?.forbiddenAttunements)}
                            onClick={() => toggleMantra(m.id)}
                            className={`w-full px-2.5 py-1.5 text-left transition-colors ${
                              taken
                                ? "bg-[#1a2c29] text-[#e8e1cf]"
                                : "hover:bg-[#1f2622]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-[#e8e1cf]">
                                {taken ? "✓ " : ""}
                                {m.name}
                              </span>
                              <span className="font-mono-dw text-[10px] text-[#c4b282]">
                                {"★".repeat(m.stars)}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center justify-between text-[10px]">
                              <span className="truncate text-[#9aa49c]">{m.description}</span>
                              <span className={`font-mono-dw ml-2 shrink-0 ${met ? "text-[#5a9e96]" : "text-[#b55050]"}`}>
                                {Object.entries(m.statReqs)
                                  .map(([k, v]) => `${v} ${k}`)
                                  .join(", ") || m.oathReq || "Any"}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* --------------------------------------------------------------- */}
          {/* TAB 3: WEAPONS & DERIVED COMBAT STATS                           */}
          {/* --------------------------------------------------------------- */}
          {activeTab === "weapons" && (
            <div className="space-y-3 p-3">
              {/* Derived Combat Stat Strip */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {[
                  { label: "Max HP", value: derived.hp, color: "text-[#e8e1cf]" },
                  { label: "Ether", value: derived.ether, color: "text-[#5a9e96]" },
                  { label: "Sanity", value: derived.sanity, color: "text-[#c4b282]" },
                  { label: "Posture", value: derived.posture, color: "text-[#e8e1cf]" },
                  { label: "Tempo", value: derived.tempo, color: "text-[#5a9e96]" },
                ].map((s) => (
                  <div key={s.label} className="dw-subpanel p-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#9aa49c]">{s.label}</div>
                    <div className={`font-mono-dw mt-0.5 text-lg font-bold ${s.color}`}>{s.value}</div>
                  </div>
                ))}
              </div>

              {/* Active Weapon & Outfit Inspector */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {selectedWeapon && (
                  <div className="dw-subpanel p-3">
                    <div className="flex items-center justify-between border-b border-[#3a433d] pb-1.5">
                      <h3 className="font-serif-dw text-sm font-bold text-[#c4b282]">
                        {selectedWeapon.name}
                      </h3>
                      <span className="font-mono-dw text-[11px] text-[#9aa49c]">
                        {selectedWeapon.weaponClass}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-[#9aa49c]">{selectedWeapon.description}</p>
                    <div className="font-mono-dw mt-3 grid grid-cols-2 gap-2 text-xs">
                      <div className="border border-[#3c453f] bg-[#131816] p-2">
                        <div className="text-[10px] text-[#9aa49c]">Base Damage</div>
                        <div className="font-bold text-[#e8e1cf]">{selectedWeapon.baseDamage}</div>
                      </div>
                      <div className="border border-[#3c453f] bg-[#131816] p-2">
                        <div className="text-[10px] text-[#9aa49c]">Swing Speed</div>
                        <div className="font-bold text-[#e8e1cf]">{selectedWeapon.swingSpeed}x</div>
                      </div>
                      <div className="border border-[#3c453f] bg-[#131816] p-2">
                        <div className="text-[10px] text-[#9aa49c]">Penetration</div>
                        <div className="font-bold text-[#5a9e96]">
                          {Math.round(selectedWeapon.penetration * 100)}%
                        </div>
                      </div>
                      <div className="border border-[#3c453f] bg-[#131816] p-2">
                        <div className="text-[10px] text-[#9aa49c]">Posture Damage</div>
                        <div className="font-bold text-[#c4b282]">{selectedWeapon.postureDamage}</div>
                      </div>
                    </div>
                    <div className="font-mono-dw mt-2.5 flex flex-wrap gap-2 text-[11px]">
                      <span className="text-[#9aa49c]">Requirements:</span>
                      {(Object.entries(selectedWeapon.statReqs) as [StatKey, number][]).map(([k, req]) => (
                        <span
                          key={k}
                          className={solver.postShrineStats[k] >= req ? "text-[#5a9e96]" : "text-[#b55050]"}
                        >
                          {req} {k} ({solver.postShrineStats[k]})
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {selectedOutfit && (
                  <div className="dw-subpanel p-3">
                    <div className="flex items-center justify-between border-b border-[#3a433d] pb-1.5">
                      <h3 className="font-serif-dw text-sm font-bold text-[#c4b282]">
                        {selectedOutfit.name}
                      </h3>
                      <span className="font-mono-dw text-[11px] text-[#5a9e96]">
                        {selectedOutfit.talent ?? "Master Armor"}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-[#9aa49c]">{selectedOutfit.description}</p>
                    <div className="font-mono-dw mt-3 grid grid-cols-3 gap-2 text-xs">
                      <div className="border border-[#3c453f] bg-[#131816] p-2">
                        <div className="text-[10px] text-[#9aa49c]">Phys Res</div>
                        <div className="font-bold text-[#e8e1cf]">{selectedOutfit.physArmor}%</div>
                      </div>
                      <div className="border border-[#3c453f] bg-[#131816] p-2">
                        <div className="text-[10px] text-[#9aa49c]">Elem Res</div>
                        <div className="font-bold text-[#5a9e96]">{selectedOutfit.elemArmor}%</div>
                      </div>
                      <div className="border border-[#3c453f] bg-[#131816] p-2">
                        <div className="text-[10px] text-[#9aa49c]">Bonus HP</div>
                        <div className="font-bold text-[#c4b282]">+{selectedOutfit.hpBonus}</div>
                      </div>
                    </div>
                    <div className="mt-3 border-t border-[#3a433d] pt-2 text-xs text-[#9aa49c]">
                      <div>
                        <strong className="text-[#e8e1cf]">Enchant:</strong> {selectedEnchant?.name} —{" "}
                        {selectedEnchant?.effect}
                      </div>
                      <div className="mt-1">
                        <strong className="text-[#e8e1cf]">Bell:</strong> {selectedBell?.name} —{" "}
                        {selectedBell?.effect}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* --------------------------------------------------------------- */}
          {/* TAB 4: SUMMARY (Screenshot-Ready deepwoken.co Summary Card)     */}
          {/* --------------------------------------------------------------- */}
          {activeTab === "summary" && (
            <div className="p-3">
              <div id="builder-summary-card" className="border border-[#9e9376] bg-[#141917] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#48524b] pb-2.5">
                  <div>
                    <h2 className="font-serif-dw text-lg font-bold text-[#e8e1cf]">{build.title}</h2>
                    <div className="font-mono-dw mt-0.5 text-[11px] text-[#9aa49c]">
                      {selectedRace?.name} • {selectedOrigin?.name} • {selectedOath?.name} •{" "}
                      {selectedWeapon?.name} ({selectedEnchant?.name}) • {selectedOutfit?.name}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={copyShareUrl}
                      className="dw-btn-secondary flex items-center gap-1 px-2.5 py-1 text-[11px]"
                    >
                      {copiedLink ? <Check className="h-3 w-3 text-[#5a9e96]" /> : <Share2 className="h-3 w-3 text-[#c4b282]" />}
                      <span>{copiedLink ? "URL Copied" : "Copy Share URL"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={copySummary}
                      className="dw-btn-primary flex items-center gap-1 px-2.5 py-1 text-[11px]"
                    >
                      {copiedSummary ? <Check className="h-3 w-3 text-[#5a9e96]" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedSummary ? "Copied Text" : "Copy Text"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShareOpen(true)}
                      className="dw-btn-secondary px-2.5 py-1 text-[11px]"
                    >
                      JSON / Modal
                    </button>
                  </div>
                </div>

                {/* Stats + Traits + Identity Grid */}
                <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div className="border border-[#3c453f] bg-[#1b211e] p-2.5">
                    <div className="font-serif-dw mb-1.5 text-[11px] font-bold uppercase text-[#c4b282]">
                      Attributes ({solver.pointsUsed}/330)
                    </div>
                    <div className="font-mono-dw space-y-0.5 text-xs">
                      {ALL_STATS.filter(
                        (s) => solver.preShrineStats[s] > 0 || solver.postShrineStats[s] > 0
                      ).map((s) => (
                        <div key={s} className="flex justify-between">
                          <span className="text-[#9aa49c]">{STAT_LABELS[s]}</span>
                          <span>
                            {build.useShrineOfOrder && solver.preShrineStats[s] !== solver.postShrineStats[s] ? (
                              <>
                                <span className="text-[#5a9e96]">{solver.preShrineStats[s]}</span>
                                <span className="mx-1 text-[#9aa49c]">→</span>
                                <strong className="text-[#c4b282]">{solver.postShrineStats[s]}</strong>
                              </>
                            ) : (
                              <strong className="text-[#e8e1cf]">{solver.postShrineStats[s]}</strong>
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="border border-[#3c453f] bg-[#1b211e] p-2.5">
                    <div className="font-serif-dw mb-1.5 text-[11px] font-bold uppercase text-[#c4b282]">
                      Traits, Equipment &amp; Combat
                    </div>
                    <div className="space-y-1 text-xs">
                      <div className="font-mono-dw text-[#e8e1cf]">
                        VIT {activeTraits.vitality} • ERU {activeTraits.erudition} • PRO {activeTraits.proficiency} • SNG {activeTraits.songchant}
                      </div>
                      <div className="font-mono-dw text-[11px] text-[#5a9e96]">
                        HP {derived.hp} | ETH {derived.ether} | SAN {derived.sanity} | POS {derived.posture}
                      </div>
                      <div className="pt-1 text-[11px] text-[#9aa49c]">
                        Bell: <span className="text-[#e8e1cf]">{selectedBell?.name}</span> | Murmur:{" "}
                        <span className="text-[#e8e1cf]">{selectedMurmur?.name}</span>
                      </div>
                      <div className="text-[11px] text-[#9aa49c]">
                        Boons:{" "}
                        <span className="text-[#5a9e96]">
                          {(build.boonIds ?? []).map((id) => db.boons?.find((b) => b.id === id)?.name ?? id).join(", ") || "None"}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#9aa49c]">
                        Flaws:{" "}
                        <span className="text-[#b55050]">
                          {(build.flawIds ?? []).map((id) => db.flaws?.find((f) => f.id === id)?.name ?? id).join(", ") || "None"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="border border-[#3c453f] bg-[#1b211e] p-2.5">
                    <div className="font-serif-dw mb-1.5 text-[11px] font-bold uppercase text-[#c4b282]">
                      Mantras ({build.mantraIds.length})
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {build.mantraIds.length === 0 ? (
                        <span className="text-xs text-[#9aa49c]">None</span>
                      ) : (
                        build.mantraIds.map((mid) => {
                          const m = db.mantras.find((x) => x.id === mid);
                          return (
                            <span
                              key={mid}
                              className="border border-[#5a9e96]/50 bg-[#182927] px-1.5 py-0.5 text-[11px] text-[#e8e1cf]"
                            >
                              {m?.name ?? mid}
                            </span>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>

                {/* Grouped Talents */}
                <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="border border-[#3c453f] bg-[#1b211e] p-2.5">
                    <div className="font-serif-dw mb-1.5 text-[11px] font-bold uppercase text-[#5a9e96]">
                      Pre-Shrine Talents ({build.preShrineTalentIds.length})
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {build.preShrineTalentIds.map((tid) => (
                        <span
                          key={tid}
                          className="border border-[#48524b] bg-[#131816] px-1.5 py-0.5 text-[11px] text-[#e8e1cf]"
                        >
                          {db.talents.find((t) => t.id === tid)?.name ?? tid}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="border border-[#3c453f] bg-[#1b211e] p-2.5">
                    <div className="font-serif-dw mb-1.5 text-[11px] font-bold uppercase text-[#c4b282]">
                      Post-Shrine Talents ({build.postShrineTalentIds.length})
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {build.postShrineTalentIds.map((tid) => (
                        <span
                          key={tid}
                          className="border border-[#9e9376]/60 bg-[#252117] px-1.5 py-0.5 text-[11px] text-[#e8e1cf]"
                        >
                          {db.talents.find((t) => t.id === tid)?.name ?? tid}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
