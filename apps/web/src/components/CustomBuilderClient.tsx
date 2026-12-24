"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Share2,
  Sparkles,
  Wand2,
} from "lucide-react";
import {
  ALL_STATS,
  ATTUNEMENT_STATS,
  AgentProgressEvent,
  AttunementStatKey,
  BuildFocus,
  BuildInput,
  CORE_STATS,
  DEFAULT_FILTER_CONSTRAINTS,
  FilterConstraints,
  GameDatabase,
  STAT_LABELS,
  StatKey,
  WEAPON_STATS,
  WeaponClass,
  decodeBuildFromQuery,
  solveBuild,
} from "@deepwoken/shared";
import { ShareModal } from "./ShareModal";

interface CustomBuilderClientProps {
  db: GameDatabase;
  metaVersion: string;
}

const DEFAULT_CUSTOM_BUILD: BuildInput = {
  title: "Custom Shadowcast Medium Build",
  focus: "PvP",
  raceId: "adret",
  originId: "lone-warrior",
  weaponId: "hero-blade-of-shadow",
  oathId: "dawnwalker",
  oathTakenPreShrine: false,
  attunements: ["SDW"],
  murmurId: "ardour",
  bellId: "run-it-back",
  enchantId: "grim",
  useShrineOfOrder: true,
  preShrineInvested: { STR: 40, AGL: 40, WIL: 32, CHA: 23, SDW: 1 },
  postShrineInvested: { FTD: 50, SDW: 60 },
  shrineOfMasteryAdjustments: {},
  preShrineTalentIds: ["showstopper", "ghost", "speed-demon", "charismatic-cast", "tough-love", "neuroplasticity"],
  postShrineTalentIds: ["exoskeleton", "to-the-finish", "dark-rift", "shadow-vortex-mastery", "dawnwalker-radiant-aura"],
  mantraIds: ["eclipse-kick", "shadow-vortex", "rising-shadow", "shadow-eruption", "radiant-kick"],
};

export function CustomBuilderClient({ db, metaVersion }: CustomBuilderClientProps) {
  const searchParams = useSearchParams();
  const [build, setBuild] = useState<BuildInput>(DEFAULT_CUSTOM_BUILD);
  const [weaponClassFilter, setWeaponClassFilter] = useState<WeaponClass | "All">("All");
  const [allowMastery, setAllowMastery] = useState(true);
  const [talentPhase, setTalentPhase] = useState<"pre" | "post">("post");
  const [talentSearch, setTalentSearch] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const [optimizeNote, setOptimizeNote] = useState<string | null>(null);
  const [shrineFlash, setShrineFlash] = useState(false);

  // Restore build from ?build=... URL parameter (shared URL or "Open in Custom Builder")
  useEffect(() => {
    const token = searchParams.get("build");
    if (token) {
      const decoded = decodeBuildFromQuery(token);
      if (decoded) {
        setBuild(decoded);
      }
    }
  }, [searchParams]);

  const activeConstraints: FilterConstraints = useMemo(
    () => ({
      ...DEFAULT_FILTER_CONSTRAINTS,
      focus: build.focus,
      allowShrineOfMastery: allowMastery,
      survivabilityFloorFortitude: 50,
      enforceLevel5Mantra: build.attunements.length > 0,
      enforceNoDeadStats: true,
      enforcePreShrineDiscipline: true,
    }),
    [build.focus, build.attunements.length, allowMastery]
  );

  // Real-time deterministic solver evaluation
  const solver = useMemo(() => solveBuild(build, db, activeConstraints), [build, db, activeConstraints]);

  const selectedWeapon = db.weapons.find((w) => w.id === build.weaponId);
  const selectedOath = db.oaths.find((o) => o.id === build.oathId);
  const filteredWeapons =
    weaponClassFilter === "All"
      ? db.weapons
      : db.weapons.filter((w) => w.weaponClass === weaponClassFilter);

  function setStat(phase: "pre" | "post" | "mastery", stat: StatKey, rawValue: number) {
    setBuild((prev) => {
      if (phase === "mastery") {
        const clamped = Math.max(-3, Math.min(0, Math.trunc(rawValue)));
        return {
          ...prev,
          shrineOfMasteryAdjustments: {
            ...(prev.shrineOfMasteryAdjustments ?? {}),
            [stat]: clamped,
          },
        };
      }
      const clamped = Math.max(0, Math.min(100, Math.trunc(rawValue)));
      if (phase === "pre") {
        return {
          ...prev,
          preShrineInvested: { ...prev.preShrineInvested, [stat]: clamped },
        };
      }
      return {
        ...prev,
        postShrineInvested: { ...prev.postShrineInvested, [stat]: clamped },
      };
    });
  }

  function nudgeStat(phase: "pre" | "post" | "mastery", stat: StatKey, delta: number) {
    const curr =
      phase === "pre"
        ? build.preShrineInvested[stat] ?? 0
        : phase === "post"
        ? build.postShrineInvested[stat] ?? 0
        : build.shrineOfMasteryAdjustments?.[stat] ?? 0;
    setStat(phase, stat, curr + delta);
  }

  function handleSimulateShrineClick() {
    setBuild((prev) => ({ ...prev, useShrineOfOrder: true }));
    setShrineFlash(true);
    setTimeout(() => setShrineFlash(false), 900);
  }

  function toggleAttunement(att: AttunementStatKey) {
    setBuild((prev) => {
      const exists = prev.attunements.includes(att);
      const next = exists ? prev.attunements.filter((a) => a !== att) : [...prev.attunements, att].slice(0, 2);
      return { ...prev, attunements: next };
    });
  }

  function toggleTalent(tid: string) {
    const key = talentPhase === "pre" ? "preShrineTalentIds" : "postShrineTalentIds";
    const otherKey = talentPhase === "pre" ? "postShrineTalentIds" : "preShrineTalentIds";

    setBuild((prev) => {
      const list = prev[key];
      if (list.includes(tid)) {
        return { ...prev, [key]: list.filter((x) => x !== tid) };
      }
      // Block mutually exclusive picks cleanly
      const talent = db.talents.find((t) => t.id === tid);
      const allSelected = new Set([...prev.preShrineTalentIds, ...prev.postShrineTalentIds]);
      const hasConflict = talent?.mutuallyExclusiveWith?.some((ex) => allSelected.has(ex));
      if (hasConflict) return prev;

      return {
        ...prev,
        [key]: [...list, tid],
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

  async function handleOptimizeWithAI() {
    setOptimizing(true);
    setOptimizeNote("Consulting AI Strategist & Shrine Solver around your locked choices...");
    try {
      const lockedConstraints: Partial<FilterConstraints> = {
        focus: build.focus,
        lockedRaceId: build.raceId,
        lockedOriginId: build.originId,
        lockedWeaponId: build.weaponId,
        lockedOathId: build.oathId,
        lockedPrimaryAttunement:
          build.oathId === "silentheart"
            ? "Attunementless"
            : build.attunements[0] ?? "Attunementless",
        lockedSecondaryAttunement: build.attunements[1],
        allowShrineOfMastery: allowMastery,
        mechanicBans: build.useShrineOfOrder ? [] : ["no_shrine_of_order"],
      };

      const res = await fetch("/api/ai/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `Optimize and complete my ${build.focus} build around ${selectedWeapon?.name ?? build.weaponId} and ${selectedOath?.name ?? build.oathId}`,
          constraints: lockedConstraints,
          lockedCustomBuild: build,
        }),
      });
      if (!res.ok || !res.body) throw new Error("AI Optimization failed");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const chunks = buf.split("\n\n");
        buf = chunks.pop() ?? "";
        for (const chunk of chunks) {
          const line = chunk.trim();
          if (!line.startsWith("data:")) continue;
          const evt = JSON.parse(line.slice(5).trim()) as AgentProgressEvent;
          setOptimizeNote(evt.step);
          if (evt.type === "complete" && evt.payload) {
            setBuild(evt.payload.build);
            setOptimizeNote(
              `Optimized cleanly (${evt.payload.solver.pointsUsed}/330 pts, Power ${evt.payload.solver.finalPower}).`
            );
          }
        }
      }
    } catch (err) {
      setOptimizeNote(err instanceof Error ? err.message : "Optimization error");
    } finally {
      setOptimizing(false);
    }
  }

  const allSelectedTalentSet = useMemo(
    () => new Set([...build.preShrineTalentIds, ...build.postShrineTalentIds]),
    [build.preShrineTalentIds, build.postShrineTalentIds]
  );

  const visibleTalents = useMemo(() => {
    const q = talentSearch.toLowerCase().trim();
    return db.talents.filter((t) => {
      if (!q) return true;
      return `${t.name} ${t.category} ${t.description} ${t.tags.join(" ")}`.toLowerCase().includes(q);
    });
  }, [db.talents, talentSearch]);

  const overBudget = solver.pointsUsed > solver.maxBudget;

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <section className="dw-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex-1 min-w-[240px]">
            <h1 className="font-serif-dw text-xs font-semibold uppercase tracking-widest text-[#c8ab6e]">
              Static / Custom Build Designer — Meta {metaVersion}
            </h1>
            <input
              id="custom-build-title"
              type="text"
              value={build.title}
              onChange={(e) => setBuild({ ...build, title: e.target.value })}
              className="font-serif-dw mt-1 w-full max-w-xl border-b border-[#8a7141]/50 bg-transparent pb-1 text-xl font-bold text-[#e6dec8] focus:border-[#c8ab6e] focus:outline-none sm:text-2xl"
              aria-label="Build Title"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              id="simulate-shrine-btn"
              onClick={handleSimulateShrineClick}
              className="dw-btn-secondary flex items-center gap-1.5 border-[#46b3a8]/70 px-3.5 py-2 text-xs text-[#46b3a8] hover:border-[#46b3a8]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Simulate Shrine of Order</span>
            </button>
            <button
              type="button"
              id="optimize-with-ai-btn"
              onClick={handleOptimizeWithAI}
              disabled={optimizing}
              className="dw-btn-primary flex items-center gap-1.5 px-4 py-2 text-xs"
            >
              {optimizing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
              <span>Fill / Optimize Remaining with AI</span>
            </button>
            <button
              type="button"
              id="custom-share-btn"
              onClick={() => setShareOpen(true)}
              className="dw-btn-secondary flex items-center gap-1.5 px-3 py-2 text-xs"
            >
              <Share2 className="h-3.5 w-3.5 text-[#c8ab6e]" />
              <span>Share</span>
            </button>
          </div>
        </div>

        {optimizeNote && (
          <div className="mt-3 flex items-center gap-2 border border-[#46b3a8]/45 bg-[#46b3a8]/10 px-3 py-1.5 text-xs text-[#a9ece4]">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>{optimizeNote}</span>
          </div>
        )}

        {/* Dropdown Build Configuration Bar */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-[11px] text-[#9ea89e]">Race / Aspect</label>
            <select
              id="select-race"
              value={build.raceId}
              onChange={(e) => setBuild({ ...build, raceId: e.target.value })}
              className="dw-select w-full px-2.5 py-1.5 text-xs"
            >
              {db.races.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({Object.entries(r.innateStats).map(([k, v]) => `+${v} ${k}`).join(", ")})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[#9ea89e]">Origin</label>
            <select
              id="select-origin"
              value={build.originId}
              onChange={(e) => setBuild({ ...build, originId: e.target.value })}
              className="dw-select w-full px-2.5 py-1.5 text-xs"
            >
              {db.origins.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[#9ea89e]">Weapon Class</label>
            <select
              id="select-weapon-class"
              value={weaponClassFilter}
              onChange={(e) => setWeaponClassFilter(e.target.value as WeaponClass | "All")}
              className="dw-select w-full px-2.5 py-1.5 text-xs"
            >
              <option value="All">All Weapon Classes</option>
              <option value="Heavy">Heavy</option>
              <option value="Medium">Medium</option>
              <option value="Light">Light</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[#9ea89e]">Specific Weapon</label>
            <select
              id="select-weapon"
              value={build.weaponId}
              onChange={(e) => setBuild({ ...build, weaponId: e.target.value })}
              className="dw-select w-full px-2.5 py-1.5 text-xs"
            >
              {filteredWeapons.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({Object.entries(w.statReqs).map(([k, v]) => `${v} ${k}`).join("/")})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[#9ea89e]">Oath</label>
            <select
              id="select-oath"
              value={build.oathId}
              onChange={(e) => setBuild({ ...build, oathId: e.target.value })}
              className="dw-select w-full px-2.5 py-1.5 text-xs"
            >
              {db.oaths.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[#9ea89e]">Focus</label>
            <select
              id="select-focus"
              value={build.focus}
              onChange={(e) => setBuild({ ...build, focus: e.target.value as BuildFocus })}
              className="dw-select w-full px-2.5 py-1.5 text-xs"
            >
              <option value="PvP">PvP</option>
              <option value="PvE">PvE</option>
              <option value="Hybrid">Hybrid</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[#9ea89e]">Murmur</label>
            <select
              id="select-murmur"
              value={build.murmurId}
              onChange={(e) => setBuild({ ...build, murmurId: e.target.value })}
              className="dw-select w-full px-2.5 py-1.5 text-xs"
            >
              {db.murmurs.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[#9ea89e]">Bell / Resonance</label>
            <select
              id="select-bell"
              value={build.bellId}
              onChange={(e) => setBuild({ ...build, bellId: e.target.value })}
              className="dw-select w-full px-2.5 py-1.5 text-xs"
            >
              {db.bells.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.category})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[#9ea89e]">Enchant</label>
            <select
              id="select-enchant"
              value={build.enchantId}
              onChange={(e) => setBuild({ ...build, enchantId: e.target.value })}
              className="dw-select w-full px-2.5 py-1.5 text-xs"
            >
              {db.enchants.map((en) => (
                <option key={en.id} value={en.id}>
                  {en.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col justify-end gap-1.5">
            <label className="flex cursor-pointer items-center justify-between border border-[#46b3a8]/45 bg-[#0a100f]/70 px-2.5 py-1 text-[11px]">
              <span className="text-[#46b3a8]">Shrine of Order</span>
              <input
                id="toggle-shrine-of-order"
                type="checkbox"
                checked={build.useShrineOfOrder}
                onChange={(e) => setBuild({ ...build, useShrineOfOrder: e.target.checked })}
                className="accent-[#46b3a8]"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between border border-[#8a7141]/40 bg-[#0a100f]/70 px-2.5 py-1 text-[11px]">
              <span className="text-[#c8ab6e]">Shrine of Mastery (-3)</span>
              <input
                id="toggle-shrine-of-mastery"
                type="checkbox"
                checked={allowMastery}
                onChange={(e) => setAllowMastery(e.target.checked)}
                className="accent-[#c8ab6e]"
              />
            </label>
          </div>
        </div>

        {/* Attunement Toggles */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-[11px] uppercase tracking-wider text-[#9ea89e]">Attunements (max 2):</span>
          {db.attunements.map((att) => {
            const active = build.attunements.includes(att.statKey);
            return (
              <button
                key={att.id}
                type="button"
                onClick={() => toggleAttunement(att.statKey)}
                className={`border px-2.5 py-1 text-xs transition-colors ${
                  active
                    ? "border-[#46b3a8] bg-[#46b3a8]/20 text-[#e6dec8]"
                    : "border-[#8a7141]/35 bg-[#0a100f]/70 text-[#9ea89e] hover:border-[#c8ab6e]"
                }`}
              >
                {att.name}
              </button>
            );
          })}
        </div>
      </section>

      {/* Live Validation Banner */}
      <section
        id="live-validation-banner"
        className={`border p-4 ${
          solver.valid
            ? "border-[#46b3a8]/55 bg-[#102422]/90"
            : "border-[#b84a4a] bg-[#2a1313]/90"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {solver.valid ? (
              <CheckCircle2 className="h-5 w-5 text-[#46b3a8]" />
            ) : (
              <AlertTriangle className="h-5 w-5 text-[#d47272]" />
            )}
            <div>
              <div className="font-serif-dw text-sm font-bold text-[#e6dec8]">
                {solver.valid
                  ? "Build Passes All Deepwoken Math & Guardrail Checks"
                  : `${solver.errors.length} Rule Violation(s) Detected`}
              </div>
              <div className="font-mono-dw text-xs text-[#9ea89e]">
                Points Used:{" "}
                <span className={overBudget ? "font-bold text-[#d47272]" : "font-bold text-[#c8ab6e]"}>
                  {solver.pointsUsed} / {solver.maxBudget}
                </span>{" "}
                | Remaining: <span className="text-[#e6dec8]">{solver.pointsRemaining}</span> | Pre-Shrine Power:{" "}
                <span className="text-[#46b3a8]">{solver.powerAtShrine}</span> | Final Power:{" "}
                <span className="text-[#c8ab6e]">{solver.finalPower}</span>
              </div>
            </div>
          </div>
        </div>

        {(solver.errors.length > 0 || solver.warnings.length > 0) && (
          <div className="mt-3 space-y-1.5">
            {solver.errors.map((e, idx) => (
              <div key={idx} className="text-xs text-[#f2b8b8]">
                <span className="font-mono-dw font-semibold">[{e.code}]</span> {e.message}
              </div>
            ))}
            {solver.warnings.map((w, idx) => (
              <div key={idx} className="text-xs text-[#e6dec8]/90">
                <span className="font-mono-dw text-[#c8ab6e]">[WARN]</span> {w.message}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Main Split Workspace: Interactive Stat Allocation Grid + Live Talent & Mantra Browser */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left 6 cols: Interactive Stat Sheet */}
        <section
          className={`dw-panel p-5 transition-all xl:col-span-6 ${
            shrineFlash ? "ring-2 ring-[#46b3a8]" : ""
          }`}
        >
          <div className="flex items-center justify-between">
            <h2 className="font-serif-dw text-base font-semibold text-[#c8ab6e]">
              Attribute Allocation Grid
            </h2>
            <span className="font-mono-dw text-xs text-[#46b3a8]">
              Innate Aspect: +{solver.innatePointsTotal} pts (free)
            </span>
          </div>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#8a7141]/40 text-[10px] uppercase tracking-wider text-[#9ea89e]">
                <tr>
                  <th className="py-2 pr-2">Attribute</th>
                  <th className="px-1.5 py-2 text-center">Base</th>
                  <th className="px-1.5 py-2 text-center">Pre-Shrine Inv.</th>
                  <th className="px-1.5 py-2 text-center text-[#46b3a8]">After Shrine</th>
                  {allowMastery && <th className="px-1.5 py-2 text-center">Mastery</th>}
                  <th className="px-1.5 py-2 text-center">Post-Shrine Inv.</th>
                  <th className="py-2 pl-2 text-right text-[#c8ab6e]">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#8a7141]/20">
                {ALL_STATS.filter(
                  (stat) =>
                    (CORE_STATS as string[]).includes(stat) ||
                    (WEAPON_STATS as string[]).includes(stat) ||
                    build.attunements.includes(stat as AttunementStatKey) ||
                    (build.preShrineInvested[stat] ?? 0) > 0 ||
                    (build.postShrineInvested[stat] ?? 0) > 0
                ).map((stat) => {
                  const base = solver.baseStats[stat];
                  const preInv = build.preShrineInvested[stat] ?? 0;
                  const afterShrine = solver.afterShrineStats[stat];
                  const delta = solver.shrineDeltas[stat];
                  const postInv = build.postShrineInvested[stat] ?? 0;
                  const masteryVal = build.shrineOfMasteryAdjustments?.[stat] ?? 0;
                  const total = solver.postShrineStats[stat];
                  const isAtt = (ATTUNEMENT_STATS as string[]).includes(stat);

                  return (
                    <tr key={stat} className="hover:bg-[#172320]/60">
                      <td className="py-2 pr-2 font-medium">
                        <span className={isAtt ? "text-[#46b3a8]" : "text-[#e6dec8]"}>{STAT_LABELS[stat]}</span>
                      </td>
                      <td className="font-mono-dw px-1.5 py-2 text-center text-[#9ea89e]">
                        {base > 0 ? `+${base}` : "0"}
                      </td>
                      <td className="px-1.5 py-2">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => nudgeStat("pre", stat, -5)}
                            className="border border-[#8a7141]/40 bg-[#0a100f] p-1 text-[#9ea89e] hover:border-[#c8ab6e] hover:text-[#e6dec8]"
                            aria-label={`Decrease pre-shrine ${stat}`}
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <input
                            id={`stat-pre-${stat}`}
                            type="number"
                            min={0}
                            max={100}
                            value={preInv}
                            onChange={(e) => setStat("pre", stat, Number(e.target.value))}
                            className="dw-input font-mono-dw w-12 py-0.5 text-center text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => nudgeStat("pre", stat, 5)}
                            className="border border-[#8a7141]/40 bg-[#0a100f] p-1 text-[#9ea89e] hover:border-[#c8ab6e] hover:text-[#e6dec8]"
                            aria-label={`Increase pre-shrine ${stat}`}
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                      <td className="font-mono-dw px-1.5 py-2 text-center">
                        <span className="text-[#46b3a8]">{afterShrine}</span>
                        {delta !== 0 && (
                          <span className={`ml-1 text-[10px] ${delta < 0 ? "text-[#d47272]" : "text-[#46b3a8]"}`}>
                            ({delta > 0 ? `+${delta}` : delta})
                          </span>
                        )}
                      </td>
                      {allowMastery && (
                        <td className="px-1.5 py-2 text-center">
                          <select
                            value={masteryVal}
                            onChange={(e) => setStat("mastery", stat, Number(e.target.value))}
                            className="dw-select font-mono-dw px-1 py-0.5 text-[11px]"
                            aria-label={`Mastery adjustment for ${stat}`}
                          >
                            <option value={0}>0</option>
                            <option value={-1}>-1</option>
                            <option value={-2}>-2</option>
                            <option value={-3}>-3</option>
                          </select>
                        </td>
                      )}
                      <td className="px-1.5 py-2">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => nudgeStat("post", stat, -5)}
                            className="border border-[#8a7141]/40 bg-[#0a100f] p-1 text-[#9ea89e] hover:border-[#c8ab6e] hover:text-[#e6dec8]"
                            aria-label={`Decrease post-shrine ${stat}`}
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <input
                            id={`stat-post-${stat}`}
                            type="number"
                            min={0}
                            max={100}
                            value={postInv}
                            onChange={(e) => setStat("post", stat, Number(e.target.value))}
                            className="dw-input font-mono-dw w-12 py-0.5 text-center text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => nudgeStat("post", stat, 5)}
                            className="border border-[#8a7141]/40 bg-[#0a100f] p-1 text-[#9ea89e] hover:border-[#c8ab6e] hover:text-[#e6dec8]"
                            aria-label={`Increase post-shrine ${stat}`}
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                      <td className="font-mono-dw py-2 pl-2 text-right font-bold text-[#c8ab6e]">{total}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right 6 cols: Live Talent & Mantra Browser */}
        <section className="space-y-6 xl:col-span-6">
          <div className="dw-panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif-dw text-base font-semibold text-[#c8ab6e]">
                Talent Picker ({allSelectedTalentSet.size} Selected)
              </h2>
              <div className="flex items-center gap-1 text-xs">
                <button
                  type="button"
                  onClick={() => setTalentPhase("pre")}
                  className={`border px-2.5 py-1 ${
                    talentPhase === "pre"
                      ? "border-[#46b3a8] bg-[#46b3a8]/20 text-[#e6dec8]"
                      : "border-[#8a7141]/35 text-[#9ea89e]"
                  }`}
                >
                  Pre-Shrine ({build.preShrineTalentIds.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTalentPhase("post")}
                  className={`border px-2.5 py-1 ${
                    talentPhase === "post"
                      ? "border-[#c8ab6e] bg-[#c8ab6e]/20 text-[#e6dec8]"
                      : "border-[#8a7141]/35 text-[#9ea89e]"
                  }`}
                >
                  Post-Shrine ({build.postShrineTalentIds.length})
                </button>
              </div>
            </div>

            <input
              type="text"
              value={talentSearch}
              onChange={(e) => setTalentSearch(e.target.value)}
              placeholder="Search talents by name, stat, or tag (e.g. Ghost, Fortitude, Posture)..."
              className="dw-input mt-3 w-full px-3 py-1.5 text-xs"
            />

            <div className="mt-3 grid max-h-[380px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
              {visibleTalents.map((talent) => {
                const statsToCheck = talentPhase === "pre" ? solver.preShrineStats : solver.postShrineStats;
                const missingEntries = (Object.entries(talent.statReqs) as [StatKey, number][]).filter(
                  ([k, req]) => statsToCheck[k] < req
                );
                const selectedInPre = build.preShrineTalentIds.includes(talent.id);
                const selectedInPost = build.postShrineTalentIds.includes(talent.id);
                const isSelected = selectedInPre || selectedInPost;
                const exclusiveBlocked =
                  !isSelected &&
                  Boolean(talent.mutuallyExclusiveWith?.some((ex) => allSelectedTalentSet.has(ex)));

                return (
                  <button
                    key={talent.id}
                    type="button"
                    disabled={exclusiveBlocked}
                    onClick={() => toggleTalent(talent.id)}
                    className={`border p-2.5 text-left transition-colors ${
                      selectedInPre
                        ? "border-[#46b3a8] bg-[#46b3a8]/15"
                        : selectedInPost
                        ? "border-[#c8ab6e] bg-[#c8ab6e]/15"
                        : exclusiveBlocked
                        ? "cursor-not-allowed border-[#b84a4a]/40 bg-[#1a1010]/60 opacity-55"
                        : "border-[#8a7141]/30 bg-[#0a100f]/75 hover:border-[#c8ab6e]/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-serif-dw text-xs font-bold text-[#e6dec8]">{talent.name}</span>
                      <span className="text-[10px] text-[#9ea89e]">
                        {selectedInPre ? "PRE" : selectedInPost ? "POST" : talent.rarity}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] text-[#9ea89e]">{talent.description}</p>
                    <div className="font-mono-dw mt-1.5 flex flex-wrap gap-1.5 text-[10px]">
                      {Object.entries(talent.statReqs).map(([k, req]) => {
                        const met = statsToCheck[k as StatKey] >= (req ?? 0);
                        return (
                          <span
                            key={k}
                            className={met ? "text-[#46b3a8]" : "text-[#d47272]"}
                          >
                            {req} {k}
                          </span>
                        );
                      })}
                      {exclusiveBlocked && <span className="text-[#d47272]">Mutually Exclusive</span>}
                      {talent.nerfedOnStatDrop && (
                        <span className="text-[#c8ab6e]">Scaling (Post-Shrine pref.)</span>
                      )}
                      {missingEntries.length === 0 && !exclusiveBlocked && (
                        <span className="text-[#46b3a8]">✓ Met</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mantra Picker */}
          <div className="dw-panel p-5">
            <h2 className="font-serif-dw text-base font-semibold text-[#c8ab6e]">
              Mantra Loadout ({build.mantraIds.length} Selected)
            </h2>
            {selectedOath?.forbiddenAttunements ? (
              <p className="mt-2 text-xs text-[#d47272]">
                {selectedOath.name} cannot equip Mantras.
              </p>
            ) : (
              <div className="mt-3 grid max-h-56 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {db.mantras
                  .filter(
                    (m) =>
                      m.attunement === "Attunementless" ||
                      (m.attunement === "Oath" && m.oathReq === build.oathId) ||
                      (m.attunement && build.attunements.includes(m.attunement as AttunementStatKey))
                  )
                  .map((m) => {
                    const selected = build.mantraIds.includes(m.id);
                    const met = (Object.entries(m.statReqs) as [StatKey, number][]).every(
                      ([k, req]) => solver.postShrineStats[k] >= req
                    );
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleMantra(m.id)}
                        className={`border p-2.5 text-left transition-colors ${
                          selected
                            ? "border-[#46b3a8] bg-[#46b3a8]/15"
                            : "border-[#8a7141]/30 bg-[#0a100f]/75 hover:border-[#c8ab6e]/70"
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-serif-dw font-bold text-[#e6dec8]">{m.name}</span>
                          <span className="font-mono-dw text-[10px] text-[#c8ab6e]">
                            {"★".repeat(m.stars)}
                          </span>
                        </div>
                        <div className="font-mono-dw mt-1 text-[10px]">
                          <span className={met ? "text-[#46b3a8]" : "text-[#d47272]"}>
                            {Object.entries(m.statReqs)
                              .map(([k, v]) => `${v} ${k}`)
                              .join(", ") || "Oath"}
                          </span>
                        </div>
                      </button>
                    );
                  })}
              </div>
            )}
          </div>
        </section>
      </div>

      {shareOpen && (
        <ShareModal build={build} solver={solver} db={db} onClose={() => setShareOpen(false)} />
      )}
    </div>
  );
}
