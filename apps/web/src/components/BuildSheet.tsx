"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Hammer,
  Share2,
  Shield,
  Sparkles,
  Swords,
} from "lucide-react";
import {
  ATTUNEMENT_STATS,
  AiBuildBlueprint,
  BuildInput,
  CORE_STATS,
  GameDatabase,
  MetaBuildReference,
  STAT_LABELS,
  SolverResult,
  StatKey,
  TalentRarity,
  WEAPON_STATS,
  encodeBuildToQuery,
} from "@deepwoken/shared";
import { ShareModal } from "./ShareModal";

interface BuildSheetProps {
  build: BuildInput;
  solver: SolverResult;
  db: GameDatabase;
  blueprint?: AiBuildBlueprint;
  metaVersion?: string;
  attemptsUsed?: number;
  metaReferences?: MetaBuildReference[];
  showOpenInCustomButton?: boolean;
}

const RARITY_STYLES: Record<TalentRarity, string> = {
  Common: "border-[#48524b] bg-[#212824] text-[#e8e1cf]",
  Rare: "border-[#9e9376] bg-[#282419] text-[#e8d9b5]",
  Advanced: "border-[#a66c3b] bg-[#291e16] text-[#ecc49e]",
  Oath: "border-[#5a9e96] bg-[#182927] text-[#a6dfd8]",
  Attunement: "border-[#557e96] bg-[#182329] text-[#b4d6e8]",
  Quest: "border-[#7d6896] bg-[#221c29] text-[#d5c6e8]",
};

export function BuildSheet({
  build,
  solver,
  db,
  blueprint,
  metaVersion,
  attemptsUsed,
  metaReferences,
  showOpenInCustomButton = true,
}: BuildSheetProps) {
  const router = useRouter();
  const [shareOpen, setShareOpen] = useState(false);

  const race = db.races.find((r) => r.id === build.raceId);
  const origin = db.origins.find((o) => o.id === build.originId);
  const weapon = db.weapons.find((w) => w.id === build.weaponId);
  const oath = db.oaths.find((o) => o.id === build.oathId);
  const murmur = db.murmurs.find((m) => m.id === build.murmurId);
  const bell = db.bells.find((b) => b.id === build.bellId);
  const enchant = db.enchants.find((e) => e.id === build.enchantId);

  const budgetPercent = Math.min(100, Math.round((solver.pointsUsed / solver.maxBudget) * 100));
  const overBudget = solver.pointsUsed > solver.maxBudget;

  function openInCustomBuilder() {
    const token = encodeBuildToQuery(build);
    router.push(`/?build=${encodeURIComponent(token)}`);
  }

  const statGroups: Array<{ title: string; keys: StatKey[] }> = [
    { title: "Core Attributes", keys: CORE_STATS },
    { title: "Weapon Attributes", keys: WEAPON_STATS },
    {
      title: "Attunements",
      keys: ATTUNEMENT_STATS.filter(
        (a) => solver.preShrineStats[a] > 0 || solver.postShrineStats[a] > 0 || build.attunements.includes(a)
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Sheet Card */}
      <div className="dw-panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="border border-[#c8ab6e]/60 bg-[#c8ab6e]/15 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-widest text-[#c8ab6e]">
                {build.focus}
              </span>
              {solver.valid ? (
                <span
                  id="build-valid-badge"
                  className="inline-flex items-center gap-1 border border-[#46b3a8]/60 bg-[#46b3a8]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#46b3a8]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  100% Mathematically Legal
                </span>
              ) : (
                <span
                  id="build-invalid-badge"
                  className="inline-flex items-center gap-1 border border-[#b84a4a] bg-[#b84a4a]/20 px-2.5 py-0.5 text-[11px] font-medium text-[#f0b4b4]"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {solver.errors.length} Rule Violation(s)
                </span>
              )}
              {metaVersion && (
                <span className="font-mono-dw border border-[#8a7141]/40 bg-[#0a100f] px-2 py-0.5 text-[11px] text-[#9ea89e]">
                  Meta {metaVersion}
                </span>
              )}
              {attemptsUsed && attemptsUsed > 1 && (
                <span className="font-mono-dw border border-[#46b3a8]/40 bg-[#0a100f] px-2 py-0.5 text-[11px] text-[#46b3a8]">
                  Auto-Corrected in {attemptsUsed} passes
                </span>
              )}
            </div>
            <h2 className="font-serif-dw mt-2 text-2xl font-bold text-[#e6dec8] sm:text-3xl">
              {build.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {showOpenInCustomButton && (
              <button
                type="button"
                id="open-in-custom-builder-btn"
                onClick={openInCustomBuilder}
                className="dw-btn-primary flex items-center gap-2 px-4 py-2 text-xs"
              >
                <Hammer className="h-3.5 w-3.5" />
                <span>Open in Builder</span>
              </button>
            )}
            <button
              type="button"
              id="open-share-modal-btn"
              onClick={() => setShareOpen(true)}
              className="dw-btn-secondary flex items-center gap-1.5 px-3.5 py-2 text-xs"
            >
              <Share2 className="h-3.5 w-3.5 text-[#c4b282]" />
              <span>Share / Export</span>
            </button>
          </div>
        </div>

        {/* Learned From Recent Meta Builds Strip (30-Day Meta-RAG) */}
        {metaReferences && metaReferences.length > 0 && (
          <div
            id="learned-from-meta-strip"
            className="mt-4 border border-[#5a9e96]/55 bg-[#15201e] p-3"
          >
            <div className="mb-2 flex items-center justify-between text-[11px]">
              <span className="font-serif-dw font-bold uppercase tracking-wider text-[#5a9e96]">
                Learned From Recent Meta Builds (Last 30 Days)
              </span>
              <span className="font-mono-dw text-[10px] text-[#9aa49c]">
                Top {metaReferences.length} verified reference blueprints
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {metaReferences.map((ref) => (
                <div
                  key={ref.buildId}
                  className="flex flex-col justify-between border border-[#3c453f] bg-[#1b211e] p-2 text-[11px]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`font-mono-dw border px-1 py-0 text-[9px] uppercase ${
                          ref.source === "youtube"
                            ? "border-[#b55050]/70 bg-[#291717] text-[#e8b4b4]"
                            : ref.source.startsWith("discord")
                            ? "border-[#5a9e96]/70 bg-[#182927] text-[#a6dfd8]"
                            : "border-[#9e9376]/70 bg-[#282419] text-[#c4b282]"
                        }`}
                      >
                        {ref.source === "youtube"
                          ? "YouTube"
                          : ref.source.startsWith("discord")
                          ? "Discord"
                          : ref.source}
                      </span>
                      <span className="font-mono-dw text-[9px] text-[#9aa49c]">{ref.category}</span>
                    </div>
                    <div className="mt-1 line-clamp-1 font-semibold text-[#e8e1cf]">{ref.title}</div>
                    <div className="text-[10px] text-[#9aa49c]">{ref.creatorOrServer}</div>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#3a433d] pt-1.5 text-[10px]">
                    <a
                      href={ref.builderUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 text-[#c4b282] hover:underline"
                    >
                      <span>deepwoken.co</span>
                      <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                    {ref.sourceUrl && (
                      <a
                        href={ref.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 text-[#5a9e96] hover:underline"
                      >
                        <span>Source</span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 330-Point Budget & Power Telemetry Strip */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="dw-subpanel p-3">
            <div className="text-[11px] uppercase tracking-wider text-[#9ea89e]">Invested Points</div>
            <div
              className={`font-mono-dw mt-1 text-xl font-bold ${
                overBudget ? "text-[#d47272]" : "text-[#c8ab6e]"
              }`}
            >
              {solver.pointsUsed} / {solver.maxBudget}
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden bg-[#0a100f]">
              <div
                className={`h-full transition-all ${overBudget ? "bg-[#b84a4a]" : "bg-[#c8ab6e]"}`}
                style={{ width: `${budgetPercent}%` }}
              />
            </div>
          </div>

          <div className="dw-subpanel p-3">
            <div className="text-[11px] uppercase tracking-wider text-[#9ea89e]">Final Power</div>
            <div className="font-mono-dw mt-1 text-xl font-bold text-[#e6dec8]">
              Power {solver.finalPower}
            </div>
            <div className="font-mono-dw mt-1 text-[11px] text-[#9ea89e]">
              {solver.pointsRemaining >= 0
                ? `${solver.pointsRemaining} pts remaining`
                : `${Math.abs(solver.pointsRemaining)} pts OVER`}
            </div>
          </div>

          <div className="dw-subpanel p-3">
            <div className="text-[11px] uppercase tracking-wider text-[#9ea89e]">Shrine of Order</div>
            <div className="font-mono-dw mt-1 text-xl font-bold text-[#46b3a8]">
              {build.useShrineOfOrder ? `Power ${solver.powerAtShrine}` : "Disabled"}
            </div>
            <div className="mt-1 text-[11px] text-[#9ea89e]">
              {build.useShrineOfOrder ? "25-pt Core/Wep cap enforced" : "Linear Power 1–20"}
            </div>
          </div>

          <div className="dw-subpanel p-3">
            <div className="text-[11px] uppercase tracking-wider text-[#9ea89e]">Innate Aspect Bonus</div>
            <div className="font-mono-dw mt-1 text-xl font-bold text-[#e6dec8]">
              +{solver.innatePointsTotal} pts
            </div>
            <div className="mt-1 text-[11px] text-[#9ea89e]">
              {race?.name ?? build.raceId} (outside 330 cap)
            </div>
          </div>
        </div>

        {/* Equipment & Identity Grid */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: "Aspect", value: race?.name ?? build.raceId },
            { label: "Origin", value: origin?.name ?? build.originId },
            { label: "Weapon", value: weapon?.name ?? build.weaponId, sub: weapon?.weaponClass },
            { label: "Oath", value: oath?.name ?? build.oathId },
            { label: "Bell & Murmur", value: bell?.name ?? build.bellId, sub: murmur?.name },
            { label: "Enchant", value: enchant?.name ?? build.enchantId },
          ].map((item) => (
            <div key={item.label} className="border border-[#8a7141]/30 bg-[#0a100f]/75 px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-[#9ea89e]">{item.label}</div>
              <div className="font-serif-dw mt-0.5 truncate text-sm font-semibold text-[#e6dec8]">
                {item.value}
              </div>
              {item.sub && <div className="text-[11px] text-[#c8ab6e]">{item.sub}</div>}
            </div>
          ))}
        </div>

        {/* Validation Errors & Warnings */}
        {(solver.errors.length > 0 || solver.warnings.length > 0) && (
          <div className="mt-4 space-y-2">
            {solver.errors.map((err, i) => (
              <div
                key={`err-${i}`}
                role="alert"
                className="flex items-start gap-2 border border-[#b84a4a] bg-[#b84a4a]/15 px-3 py-2 text-xs text-[#f2c2c2]"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#d47272]" />
                <span>
                  <strong className="font-mono-dw uppercase">[{err.code}]</strong> {err.message}
                </span>
              </div>
            ))}
            {solver.warnings.map((w, i) => (
              <div
                key={`warn-${i}`}
                className="flex items-start gap-2 border border-[#c8ab6e]/50 bg-[#c8ab6e]/10 px-3 py-2 text-xs text-[#e6dec8]"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#c8ab6e]" />
                <span>{w.message}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Main Two-Column Grid: Stat Table + Talents/Mantras */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Deepwoken Stat-Column Sheet */}
        <div className="dw-panel p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h3 className="font-serif-dw flex items-center gap-2 text-base font-semibold text-[#c8ab6e]">
              <Shield className="h-4 w-4" /> Attribute Breakdown
            </h3>
            <span className="font-mono-dw text-[11px] text-[#9ea89e]">Base | Pre | Δ | Post</span>
          </div>

          <div className="mt-4 space-y-4">
            {statGroups.map(
              (group) =>
                group.keys.length > 0 && (
                  <div key={group.title}>
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9ea89e]">
                      {group.title}
                    </div>
                    <div className="overflow-x-auto border border-[#8a7141]/30">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#0a100f]/90 text-[10px] uppercase tracking-wider text-[#9ea89e]">
                          <tr>
                            <th className="px-2.5 py-1.5">Stat</th>
                            <th className="px-2 py-1.5 text-right">Base</th>
                            <th className="px-2 py-1.5 text-right">Pre</th>
                            <th className="px-2 py-1.5 text-right">Shrine Δ</th>
                            <th className="px-2.5 py-1.5 text-right text-[#c8ab6e]">Final</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#8a7141]/20">
                          {group.keys.map((stat) => {
                            const base = solver.baseStats[stat];
                            const pre = solver.preShrineStats[stat];
                            const delta = solver.shrineDeltas[stat];
                            const finalVal = solver.postShrineStats[stat];
                            const isAtt = (ATTUNEMENT_STATS as string[]).includes(stat);
                            return (
                              <tr key={stat} className="bg-[#111a18]/60 hover:bg-[#172320]/80">
                                <td className="px-2.5 py-1.5 font-medium text-[#e6dec8]">
                                  <span className={isAtt ? "text-[#46b3a8]" : ""}>{STAT_LABELS[stat]}</span>
                                </td>
                                <td className="font-mono-dw px-2 py-1.5 text-right text-[#9ea89e]">
                                  {base > 0 ? `+${base}` : "—"}
                                </td>
                                <td className="font-mono-dw px-2 py-1.5 text-right text-[#e6dec8]">{pre}</td>
                                <td
                                  className={`font-mono-dw px-2 py-1.5 text-right ${
                                    delta < 0
                                      ? "text-[#d47272]"
                                      : delta > 0
                                      ? "text-[#46b3a8]"
                                      : "text-[#9ea89e]/60"
                                  }`}
                                >
                                  {delta === 0 ? "0" : delta > 0 ? `+${delta}` : delta}
                                </td>
                                <td className="font-mono-dw px-2.5 py-1.5 text-right font-bold text-[#c8ab6e]">
                                  {finalVal}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )
            )}
          </div>
        </div>

        {/* Right: Talents & Mantras */}
        <div className="space-y-6 lg:col-span-7">
          {/* Talents */}
          <div className="dw-panel p-5">
            <h3 className="font-serif-dw flex items-center gap-2 text-base font-semibold text-[#c8ab6e]">
              <Sparkles className="h-4 w-4" /> Unlocked Talents ({build.preShrineTalentIds.length + build.postShrineTalentIds.length})
            </h3>

            {build.preShrineTalentIds.length > 0 && (
              <div className="mt-3">
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#46b3a8]">
                  Pre-Shrine Talents (Acquire before Power {solver.powerAtShrine} Shrine)
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {build.preShrineTalentIds.map((id) => {
                    const t = db.talents.find((x) => x.id === id);
                    if (!t) return null;
                    return (
                      <div key={id} className={`border p-2.5 ${RARITY_STYLES[t.rarity]}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-serif-dw text-xs font-bold">{t.name}</span>
                          <span className="text-[10px] uppercase tracking-wider opacity-80">{t.rarity}</span>
                        </div>
                        <p className="mt-1 text-[11px] leading-snug opacity-85">{t.description}</p>
                        <div className="font-mono-dw mt-1.5 text-[10px] opacity-75">
                          Req: {Object.entries(t.statReqs).map(([k, v]) => `${v} ${k}`).join(", ") || "None"}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-4">
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#c8ab6e]">
                Post-Shrine Talents
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {build.postShrineTalentIds.map((id) => {
                  const t = db.talents.find((x) => x.id === id);
                  if (!t) return null;
                  return (
                    <div key={id} className={`border p-2.5 ${RARITY_STYLES[t.rarity]}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-serif-dw text-xs font-bold">{t.name}</span>
                        <span className="text-[10px] uppercase tracking-wider opacity-80">{t.rarity}</span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug opacity-85">{t.description}</p>
                      <div className="font-mono-dw mt-1.5 text-[10px] opacity-75">
                        Req: {Object.entries(t.statReqs).map(([k, v]) => `${v} ${k}`).join(", ") || "Oath"}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Mantras */}
          <div className="dw-panel p-5">
            <h3 className="font-serif-dw flex items-center gap-2 text-base font-semibold text-[#c8ab6e]">
              <Swords className="h-4 w-4" /> Mantra Loadout ({build.mantraIds.length})
            </h3>
            {build.mantraIds.length === 0 ? (
              <p className="mt-2 text-xs text-[#9ea89e]">
                No Mantras equipped ({oath?.forbiddenAttunements ? `${oath.name} forsakes the Song` : "None selected"}).
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {build.mantraIds.map((mid) => {
                  const m = db.mantras.find((x) => x.id === mid);
                  if (!m) return null;
                  return (
                    <div key={mid} className="dw-subpanel p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-serif-dw text-xs font-bold text-[#e6dec8]">{m.name}</span>
                        <span className="font-mono-dw text-[10px] text-[#46b3a8]">
                          {"★".repeat(m.stars)} {m.type}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#9ea89e]">{m.description}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Power 1-20 Progression Plan */}
      <div className="dw-panel p-5">
        <h3 className="font-serif-dw text-base font-semibold text-[#c8ab6e]">
          Power 1 → 20 Progression Roadmap
        </h3>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
          {solver.progressionPlan.map((step, idx) => (
            <div key={idx} className="dw-subpanel flex flex-col p-3">
              <div className="flex items-center justify-between text-[10px] uppercase tracking-wider">
                <span className="font-mono-dw text-[#46b3a8]">{step.powerRange}</span>
                <span className="text-[#c8ab6e]">{step.phase}</span>
              </div>
              <div className="font-serif-dw mt-1.5 text-xs font-bold text-[#e6dec8]">{step.title}</div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[#9ea89e]">{step.details}</p>
            </div>
          ))}
        </div>
      </div>

      {/* AI Reasoning & Clickable Deepwoken Wiki Citations */}
      {blueprint && (
        <div className="dw-panel p-5">
          <h3 className="font-serif-dw flex items-center gap-2 text-base font-semibold text-[#c8ab6e]">
            <BookOpen className="h-4 w-4" /> Strategist Notes &amp; Deepwoken Wiki Citations
          </h3>
          <p className="mt-2.5 text-sm leading-relaxed text-[#e6dec8]">{blueprint.reasoning}</p>
          {blueprint.synergyNotes.length > 0 && (
            <ul className="mt-3 space-y-1.5 text-xs text-[#9ea89e]">
              {blueprint.synergyNotes.map((note, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rotate-45 bg-[#c8ab6e]" />
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          )}

          {blueprint.wikiCitations.length > 0 && (
            <div className="mt-4 border-t border-[#8a7141]/30 pt-4">
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#46b3a8]">
                Verified Deepwoken Wiki Sources
              </div>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {blueprint.wikiCitations.map((cit, i) => (
                  <a
                    key={i}
                    href={cit.url}
                    target="_blank"
                    rel="noreferrer"
                    className="dw-subpanel group block p-3 transition-colors hover:border-[#46b3a8]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-serif-dw text-xs font-semibold text-[#e6dec8] group-hover:text-[#46b3a8]">
                        {cit.pageTitle} — {cit.section}
                      </span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#46b3a8]" />
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] text-[#9ea89e]">{cit.snippet}</p>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {shareOpen && (
        <ShareModal build={build} solver={solver} db={db} onClose={() => setShareOpen(false)} />
      )}
    </div>
  );
}
