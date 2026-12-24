"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Plus, ShieldAlert, ShieldCheck, SlidersHorizontal, X } from "lucide-react";
import {
  ATTUNEMENT_STATS,
  AttunementStatKey,
  BuildFocus,
  DEFAULT_FILTER_CONSTRAINTS,
  FilterConstraints,
  GameDatabase,
  MechanicBan,
  STAT_LABELS,
  WeaponClass,
} from "@deepwoken/shared";

interface FilterDrawerProps {
  db: GameDatabase;
  constraints: FilterConstraints;
  onChange: (next: FilterConstraints) => void;
  metaVersion: string;
}

const MECHANIC_BANS: Array<{ id: MechanicBan; label: string }> = [
  { id: "no_shrine_of_order", label: "No Shrine of Order" },
  { id: "no_attunementless", label: "No Attunementless" },
  { id: "no_heretics_sutra", label: "No Heretic's Sutra" },
  { id: "no_multi_attunement", label: "No Multi-Attunement" },
];

export function FilterDrawer({ db, constraints, onChange, metaVersion }: FilterDrawerProps) {
  const [open, setOpen] = useState(true);
  const [doText, setDoText] = useState("");
  const [dontText, setDontText] = useState("");

  function update<K extends keyof FilterConstraints>(key: K, value: FilterConstraints[K]) {
    onChange({ ...constraints, [key]: value });
  }

  function toggleArrayItem<T extends string>(key: "mandatoryTalentIds" | "bannedOathIds" | "bannedWeaponIds" | "bannedTalentIds" | "mechanicBans", value: T) {
    const arr = constraints[key] as T[];
    const next = arr.includes(value) ? arr.filter((x) => x !== value) : [...arr, value];
    onChange({ ...constraints, [key]: next });
  }

  function addCustomRule(type: "do" | "dont") {
    const val = (type === "do" ? doText : dontText).trim();
    if (!val) return;
    if (type === "do") {
      update("customDoRules", [...constraints.customDoRules, val]);
      setDoText("");
    } else {
      update("customDontRules", [...constraints.customDontRules, val]);
      setDontText("");
    }
  }

  const activeConstraintCount =
    (constraints.lockedRaceId ? 1 : 0) +
    (constraints.lockedWeaponClass ? 1 : 0) +
    (constraints.lockedWeaponId ? 1 : 0) +
    (constraints.lockedOathId ? 1 : 0) +
    (constraints.lockedPrimaryAttunement ? 1 : 0) +
    constraints.mandatoryTalentIds.length +
    constraints.bannedOathIds.length +
    constraints.bannedWeaponIds.length +
    constraints.bannedTalentIds.length +
    constraints.mechanicBans.length +
    constraints.customDoRules.length +
    constraints.customDontRules.length;

  return (
    <section className="dw-panel p-4 sm:p-5" aria-label="What To Do and What Not To Do Filters">
      <button
        type="button"
        id="toggle-filter-drawer-btn"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between text-left"
      >
        <div className="flex items-center gap-2.5">
          <SlidersHorizontal className="h-4 w-4 text-[#c8ab6e]" />
          <h2 className="font-serif-dw text-sm font-semibold tracking-wider text-[#e6dec8] sm:text-base">
            WHAT TO DO / WHAT NOT TO DO CONSTRAINTS
          </h2>
          {activeConstraintCount > 0 && (
            <span className="font-mono-dw border border-[#c8ab6e]/60 bg-[#c8ab6e]/15 px-2 py-0.5 text-[11px] text-[#c8ab6e]">
              {activeConstraintCount} active
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 text-xs text-[#9ea89e]">
          <span className="hidden sm:inline">Enforced deterministically by Solver</span>
          {open ? <ChevronUp className="h-4 w-4 text-[#c8ab6e]" /> : <ChevronDown className="h-4 w-4 text-[#c8ab6e]" />}
        </div>
      </button>

      {open && (
        <div className="mt-4 space-y-5 border-t border-[#8a7141]/35 pt-4">
          {/* Row 1: Hard Constraints (Must Include / Locks) */}
          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#46b3a8]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Must Include (Hard Locks)
              </div>
              <button
                type="button"
                onClick={() => onChange({ ...DEFAULT_FILTER_CONSTRAINTS })}
                className="text-[11px] text-[#9ea89e] underline decoration-[#8a7141]/60 underline-offset-2 hover:text-[#e6dec8]"
              >
                Reset Defaults
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] text-[#9ea89e]">Focus</label>
                <select
                  id="filter-focus"
                  value={constraints.focus ?? "PvP"}
                  onChange={(e) => update("focus", e.target.value as BuildFocus)}
                  className="dw-select w-full px-2.5 py-1.5 text-xs"
                >
                  <option value="PvP">PvP (Chime / Ganks)</option>
                  <option value="PvE">PvE (Layer 2 / Diluvian)</option>
                  <option value="Hybrid">Hybrid</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-[#9ea89e]">Lock Race / Aspect</label>
                <select
                  id="filter-race"
                  value={constraints.lockedRaceId ?? ""}
                  onChange={(e) => update("lockedRaceId", e.target.value || undefined)}
                  className="dw-select w-full px-2.5 py-1.5 text-xs"
                >
                  <option value="">Any Aspect (AI Choice)</option>
                  {db.races.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({Object.entries(r.innateStats).map(([k, v]) => `+${v} ${k}`).join(", ")})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-[#9ea89e]">Lock Weapon Class</label>
                <select
                  id="filter-weapon-class"
                  value={constraints.lockedWeaponClass ?? ""}
                  onChange={(e) => update("lockedWeaponClass", (e.target.value || undefined) as WeaponClass | undefined)}
                  className="dw-select w-full px-2.5 py-1.5 text-xs"
                >
                  <option value="">Any Class</option>
                  <option value="Heavy">Heavy</option>
                  <option value="Medium">Medium</option>
                  <option value="Light">Light</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-[#9ea89e]">Lock Specific Weapon</label>
                <select
                  id="filter-weapon"
                  value={constraints.lockedWeaponId ?? ""}
                  onChange={(e) => update("lockedWeaponId", e.target.value || undefined)}
                  className="dw-select w-full px-2.5 py-1.5 text-xs"
                >
                  <option value="">Any Weapon</option>
                  {db.weapons.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.weaponClass})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-[#9ea89e]">Lock Oath</label>
                <select
                  id="filter-oath"
                  value={constraints.lockedOathId ?? ""}
                  onChange={(e) => update("lockedOathId", e.target.value || undefined)}
                  className="dw-select w-full px-2.5 py-1.5 text-xs"
                >
                  <option value="">Any Oath</option>
                  {db.oaths.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-[#9ea89e]">Lock Primary Attunement</label>
                <select
                  id="filter-attunement"
                  value={constraints.lockedPrimaryAttunement ?? ""}
                  onChange={(e) =>
                    update(
                      "lockedPrimaryAttunement",
                      (e.target.value || undefined) as AttunementStatKey | "Attunementless" | undefined
                    )
                  }
                  className="dw-select w-full px-2.5 py-1.5 text-xs"
                >
                  <option value="">Any Attunement</option>
                  <option value="Attunementless">Attunementless</option>
                  {ATTUNEMENT_STATS.map((att) => (
                    <option key={att} value={att}>
                      {STAT_LABELS[att]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Mandatory Talents Picker */}
            <div className="mt-3">
              <label className="mb-1.5 block text-[11px] text-[#9ea89e]">Mandatory Talents</label>
              <div className="flex flex-wrap gap-1.5">
                {["exoskeleton", "to-the-finish", "ghost", "showstopper", "ardour-scream", "tough-love", "brick-wall", "heretics-sutra", "neuroplasticity"].map(
                  (tid) => {
                    const talent = db.talents.find((t) => t.id === tid);
                    if (!talent) return null;
                    const active = constraints.mandatoryTalentIds.includes(tid);
                    return (
                      <button
                        key={tid}
                        type="button"
                        onClick={() => toggleArrayItem("mandatoryTalentIds", tid)}
                        className={`border px-2.5 py-1 text-[11px] transition-colors ${
                          active
                            ? "border-[#46b3a8] bg-[#46b3a8]/20 text-[#e6dec8]"
                            : "border-[#8a7141]/35 bg-[#0a100f]/70 text-[#9ea89e] hover:border-[#c8ab6e]/70"
                        }`}
                      >
                        {active ? "✓ " : "+ "}
                        {talent.name}
                      </button>
                    );
                  }
                )}
              </div>
            </div>
          </div>

          <div className="dw-divider" />

          {/* Row 2: Never Include (Blacklists & Mechanic Bans) */}
          <div>
            <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#d47272]">
              <ShieldAlert className="h-3.5 w-3.5" />
              Never Include (Hard Blacklists &amp; Mechanic Bans)
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div>
                <div className="mb-1.5 text-[11px] text-[#9ea89e]">Mechanic Bans</div>
                <div className="flex flex-wrap gap-1.5">
                  {MECHANIC_BANS.map((ban) => {
                    const active = constraints.mechanicBans.includes(ban.id);
                    return (
                      <button
                        key={ban.id}
                        type="button"
                        id={`ban-${ban.id}`}
                        onClick={() => toggleArrayItem("mechanicBans", ban.id)}
                        className={`border px-2.5 py-1 text-[11px] transition-colors ${
                          active
                            ? "border-[#b84a4a] bg-[#b84a4a]/25 text-[#f0d0d0]"
                            : "border-[#8a7141]/35 bg-[#0a100f]/70 text-[#9ea89e] hover:border-[#b84a4a]/60"
                        }`}
                      >
                        {active ? "✕ " : ""}
                        {ban.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[11px] text-[#9ea89e]">Ban Specific Oaths</div>
                <div className="flex flex-wrap gap-1.5">
                  {db.oaths.map((o) => {
                    const banned = constraints.bannedOathIds.includes(o.id);
                    return (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => toggleArrayItem("bannedOathIds", o.id)}
                        className={`border px-2 py-0.5 text-[11px] transition-colors ${
                          banned
                            ? "border-[#b84a4a] bg-[#b84a4a]/25 text-[#f0d0d0] line-through"
                            : "border-[#8a7141]/30 bg-[#0a100f]/60 text-[#9ea89e] hover:border-[#b84a4a]/60"
                        }`}
                      >
                        {o.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="dw-divider" />

          {/* Row 3: Meta Guardrails & Progression Limits */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#c8ab6e]">
                Meta Guardrails (Solver Verified)
              </div>

              <label className="flex cursor-pointer items-center justify-between border border-[#8a7141]/30 bg-[#0a100f]/60 px-3 py-2 text-xs">
                <span>No Dead Stats (Reject near-breakpoint waste)</span>
                <input
                  type="checkbox"
                  checked={constraints.enforceNoDeadStats}
                  onChange={(e) => update("enforceNoDeadStats", e.target.checked)}
                  className="accent-[#c8ab6e]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between border border-[#8a7141]/30 bg-[#0a100f]/60 px-3 py-2 text-xs">
                <span>Level 5 Mantra Enforcement (80 Primary Attunement)</span>
                <input
                  type="checkbox"
                  checked={constraints.enforceLevel5Mantra}
                  onChange={(e) => update("enforceLevel5Mantra", e.target.checked)}
                  className="accent-[#46b3a8]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between border border-[#8a7141]/30 bg-[#0a100f]/60 px-3 py-2 text-xs">
                <span>Pre-Shrine Discipline (Block scaling nerf on stat drop)</span>
                <input
                  type="checkbox"
                  checked={constraints.enforcePreShrineDiscipline}
                  onChange={(e) => update("enforcePreShrineDiscipline", e.target.checked)}
                  className="accent-[#c8ab6e]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between border border-[#46b3a8]/35 bg-[#0a100f]/60 px-3 py-2 text-xs">
                <span>
                  Follow Latest Weekly Meta (<span className="font-mono-dw text-[#46b3a8]">{metaVersion}</span>)
                </span>
                <input
                  type="checkbox"
                  checked={constraints.followLatestWeeklyMeta}
                  onChange={(e) => update("followLatestWeeklyMeta", e.target.checked)}
                  className="accent-[#46b3a8]"
                />
              </label>
            </div>

            <div className="space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#c8ab6e]">
                Progression Limits &amp; Survivability Floor
              </div>

              <div className="border border-[#8a7141]/30 bg-[#0a100f]/60 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span>Survivability Floor (Min Post-Shrine Fortitude)</span>
                  <span className="font-mono-dw text-[#c8ab6e]">{constraints.survivabilityFloorFortitude} FTD</span>
                </div>
                <div className="mt-2 flex gap-2">
                  {[0, 40, 50].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => update("survivabilityFloorFortitude", v)}
                      className={`font-mono-dw flex-1 border py-1 text-xs ${
                        constraints.survivabilityFloorFortitude === v
                          ? "border-[#c8ab6e] bg-[#c8ab6e]/20 text-[#e6dec8]"
                          : "border-[#8a7141]/35 text-[#9ea89e]"
                      }`}
                    >
                      {v === 0 ? "None" : `${v} FTD`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border border-[#8a7141]/30 bg-[#0a100f]/60 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span>Max Shrine of Order Power</span>
                  <span className="font-mono-dw text-[#46b3a8]">Power {constraints.maxShrinePower}</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={19}
                  value={constraints.maxShrinePower}
                  onChange={(e) => update("maxShrinePower", Number(e.target.value))}
                  className="mt-2 w-full accent-[#46b3a8]"
                />
                <label className="mt-2 flex cursor-pointer items-center justify-between text-xs text-[#9ea89e]">
                  <span>Allow Shrine of Mastery (-3 stat adjustment)</span>
                  <input
                    type="checkbox"
                    checked={constraints.allowShrineOfMastery}
                    onChange={(e) => update("allowShrineOfMastery", e.target.checked)}
                    className="accent-[#46b3a8]"
                  />
                </label>
              </div>
            </div>
          </div>

          <div className="dw-divider" />

          {/* Row 4: Custom Do / Don't Text Rules */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#46b3a8]">Custom DO Rules</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={doText}
                  onChange={(e) => setDoText(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addCustomRule("do"))}
                  placeholder='e.g. "DO prioritize posture damage"'
                  className="dw-input flex-1 px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() => addCustomRule("do")}
                  className="dw-btn-secondary flex items-center gap-1 px-3 py-1.5 text-xs"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </div>
              {constraints.customDoRules.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {constraints.customDoRules.map((rule, i) => (
                    <span
                      key={i}
                      className="inline-flex items-center gap-1 border border-[#46b3a8]/50 bg-[#46b3a8]/15 px-2 py-0.5 text-[11px] text-[#e6dec8]"
                    >
                      {rule}
                      <button
                        type="button"
                        onClick={() =>
                          update(
                            "customDoRules",
                            constraints.customDoRules.filter((_, idx) => idx !== i)
                          )
                        }
                        aria-label="Remove rule"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#d47272]">Custom DON&apos;T Rules</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={dontText}
                  onChange={(e) => setDontText(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addCustomRule("dont"))}
                  placeholder='e.g. "DON&apos;T use Glass Cannon"'
                  className="dw-input flex-1 px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() => addCustomRule("dont")}
                  className="dw-btn-secondary flex items-center gap-1 px-3 py-1.5 text-xs"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </div>
              {constraints.customDontRules.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {constraints.customDontRules.map((rule, i) => (
                    <span
                      key={i}
                      className="inline-flex items-center gap-1 border border-[#b84a4a]/60 bg-[#b84a4a]/20 px-2 py-0.5 text-[11px] text-[#f0d0d0]"
                    >
                      {rule}
                      <button
                        type="button"
                        onClick={() =>
                          update(
                            "customDontRules",
                            constraints.customDontRules.filter((_, idx) => idx !== i)
                          )
                        }
                        aria-label="Remove rule"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
