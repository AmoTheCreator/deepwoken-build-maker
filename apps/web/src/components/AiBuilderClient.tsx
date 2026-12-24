"use client";

import { useState } from "react";
import { Loader2, Sparkles, Terminal, CheckCircle2 } from "lucide-react";
import {
  AgentProgressEvent,
  DEFAULT_FILTER_CONSTRAINTS,
  FilterConstraints,
  GameDatabase,
  GeneratedBuildResponse,
  MetaStandardsStore,
} from "@deepwoken/shared";
import { FilterDrawer } from "./FilterDrawer";
import { BuildSheet } from "./BuildSheet";

interface AiBuilderClientProps {
  db: GameDatabase;
  meta: MetaStandardsStore;
  aiMode: { provider: string; model: string; isMock: boolean };
  initialResult: GeneratedBuildResponse;
}

const PRESETS: Array<{ label: string; prompt: string; patch?: Partial<FilterConstraints> }> = [
  {
    label: "PvP Shadowcast Medium",
    prompt: "PvP Shadowcast Medium build for Chime 1v1s with high ether drain, Ghost, and Level 5 Shadowcast mantras",
    patch: { focus: "PvP", lockedWeaponClass: "Medium", lockedPrimaryAttunement: "SDW", lockedOathId: undefined },
  },
  {
    label: "Layer 2 PvE Diluvian Frostdraw",
    prompt: "Layer 2 PvE Diluvian Mechanism Frostdraw build with Gran Sudaruska, Dawnwalker, Warden's Blades, and high survivability",
    patch: { focus: "PvE", lockedPrimaryAttunement: "FRS", lockedOathId: "dawnwalker", lockedWeaponClass: "Heavy" },
  },
  {
    label: "Silentheart Heavy Posture Breaker",
    prompt: "Silentheart Heavy posture breaker with Railblade, Showstopper, Heavy Hands, and Ardour Scream",
    patch: { focus: "PvP", lockedOathId: "silentheart", lockedPrimaryAttunement: "Attunementless", lockedWeaponClass: "Heavy" },
  },
  {
    label: "Jetstriker Galebreathe Curved Blade",
    prompt: "High-mobility PvP Galebreathe Jetstriker using Curved Blade of Winds with Specter Path and Tap Dancer",
    patch: { focus: "PvP", lockedOathId: "jetstriker", lockedPrimaryAttunement: "GAL", lockedWeaponClass: "Medium" },
  },
];

const PIPELINE_STEPS = [
  "Loading Current Meta Standards",
  "Searching 30-Day Meta Builds",
  "Searching Deepwoken Wiki",
  "Querying Talent DB",
  "Drafting Blueprint",
  "Solving Shrine of Order",
  "Verifying 330-Point Cap",
  "Complete",
];

export function AiBuilderClient({ db, meta, aiMode, initialResult }: AiBuilderClientProps) {
  const [prompt, setPrompt] = useState(
    "PvP Shadowcast Medium build for Chime 1v1s with high ether drain, Ghost, and Level 5 Shadowcast mantras"
  );
  const [constraints, setConstraints] = useState<FilterConstraints>({ ...DEFAULT_FILTER_CONSTRAINTS });
  const [loading, setLoading] = useState(false);
  const [currentStep, setCurrentStep] = useState<string>("Complete");
  const [events, setEvents] = useState<AgentProgressEvent[]>([]);
  const [result, setResult] = useState<GeneratedBuildResponse>(initialResult);
  const [error, setError] = useState<string | null>(null);

  async function handleGenerate(overridePrompt?: string, overrideConstraints?: FilterConstraints) {
    const activePrompt = (overridePrompt ?? prompt).trim();
    const activeConstraints = overrideConstraints ?? constraints;
    if (!activePrompt) return;

    setLoading(true);
    setError(null);
    setEvents([]);
    setCurrentStep("Loading Current Meta Standards");

    try {
      const res = await fetch("/api/ai/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: activePrompt, constraints: activeConstraints }),
      });
      if (!res.ok || !res.body) {
        throw new Error(`Build generation failed (HTTP ${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() ?? "";

        for (const raw of parts) {
          const line = raw.trim();
          if (!line.startsWith("data:")) continue;
          const jsonText = line.slice(5).trim();
          if (!jsonText) continue;
          const evt = JSON.parse(jsonText) as AgentProgressEvent;
          setCurrentStep(evt.step);
          setEvents((prev) => [...prev, evt]);
          if (evt.type === "complete" && evt.payload) {
            setResult(evt.payload);
          } else if (evt.type === "error") {
            setError(evt.detail ?? "Agent error");
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error");
    } finally {
      setLoading(false);
    }
  }

  function applyPreset(preset: (typeof PRESETS)[number]) {
    const nextConstraints: FilterConstraints = {
      ...DEFAULT_FILTER_CONSTRAINTS,
      ...(preset.patch ?? {}),
    };
    setPrompt(preset.prompt);
    setConstraints(nextConstraints);
    handleGenerate(preset.prompt, nextConstraints);
  }

  return (
    <div className="space-y-6">
      {/* Hero / Prompt Header */}
      <section className="dw-panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-serif-dw text-2xl font-bold tracking-wider text-[#e6dec8] sm:text-3xl">
              AI BUILD STRATEGIST &amp; SHRINE SOLVER
            </h1>
            <p className="mt-1.5 max-w-3xl text-sm text-[#9ea89e]">
              Describe your ideal Deepwoken build in natural language. Our AI Strategist consults the structured Talent DB, live{" "}
              <span className="font-mono-dw text-[#46b3a8]">{meta.version}</span> Meta Standards, and Deepwoken Wiki—then our deterministic Shrine of Order engine verifies every single point of the{" "}
              <span className="font-mono-dw text-[#c8ab6e]">330 / 330</span> budget.
            </p>
          </div>
          <div className="dw-subpanel px-3 py-2 text-right text-xs">
            <div className="text-[10px] uppercase tracking-wider text-[#9ea89e]">Strategist Engine</div>
            <div className="font-mono-dw mt-0.5 text-[#c8ab6e]">
              {aiMode.isMock ? "Offline Demo Strategist" : `${aiMode.provider} / ${aiMode.model}`}
            </div>
          </div>
        </div>

        {/* Preset Chips */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-[11px] uppercase tracking-wider text-[#9ea89e]">Presets:</span>
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => applyPreset(preset)}
              disabled={loading}
              className="border border-[#8a7141]/55 bg-[#0a100f]/80 px-3 py-1 text-xs text-[#e6dec8] transition-colors hover:border-[#c8ab6e] hover:bg-[#172320] disabled:opacity-50"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Prompt Input & Generate Button */}
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <textarea
            id="ai-prompt-input"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={2}
            placeholder="Describe your build: weapon, oath, attunement, PvP/PvE focus, playstyle..."
            className="dw-input flex-1 resize-none px-4 py-3 text-sm text-[#e6dec8] placeholder:text-[#9ea89e]/60"
          />
          <button
            type="button"
            id="generate-ai-build-btn"
            onClick={() => handleGenerate()}
            disabled={loading}
            className="dw-btn-primary flex items-center justify-center gap-2 px-6 py-3 text-sm sm:w-56"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Forging Build...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                <span>Forge Legal Build</span>
              </>
            )}
          </button>
        </div>

        {/* Live Agent Pipeline Status Bar */}
        <div className="mt-4 border border-[#8a7141]/35 bg-[#0a100f]/85 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <Terminal className="h-3.5 w-3.5 text-[#46b3a8]" />
              <span className="font-mono-dw text-[#c8ab6e]">Pipeline:</span>
              <span id="agent-status-text" className="font-mono-dw text-[#e6dec8]">
                {currentStep}
              </span>
            </div>
            <div className="font-mono-dw text-[11px] text-[#9ea89e]">
              Active Meta: <span className="text-[#46b3a8]">{result.metaVersion}</span> | Tool Calls:{" "}
              <span className="text-[#c8ab6e]">{result.toolTrace.length}</span> | Attempts:{" "}
              <span className="text-[#e6dec8]">{result.attemptsUsed}</span>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {PIPELINE_STEPS.map((step) => {
              const reached =
                currentStep === "Complete" ||
                events.some((e) => e.step === step) ||
                currentStep === step;
              const isCurrent = loading && currentStep === step;
              return (
                <span
                  key={step}
                  className={`font-mono-dw inline-flex items-center gap-1 border px-2 py-0.5 text-[10px] ${
                    isCurrent
                      ? "border-[#c8ab6e] bg-[#c8ab6e]/20 text-[#e6dec8]"
                      : reached
                      ? "border-[#46b3a8]/50 bg-[#46b3a8]/10 text-[#46b3a8]"
                      : "border-[#8a7141]/25 text-[#9ea89e]/60"
                  }`}
                >
                  {reached && !isCurrent && <CheckCircle2 className="h-2.5 w-2.5" />}
                  {step}
                </span>
              );
            })}
          </div>
        </div>

        {error && (
          <div role="alert" className="mt-3 border border-[#b84a4a] bg-[#b84a4a]/15 px-3 py-2 text-xs text-[#f0c0c0]">
            {error}
          </div>
        )}
      </section>

      {/* Collapsible Do / Don't Filter Drawer */}
      <FilterDrawer
        db={db}
        constraints={constraints}
        onChange={setConstraints}
        metaVersion={meta.version}
      />

      {/* Generated Deepwoken Build Sheet */}
      <BuildSheet
        build={result.build}
        solver={result.solver}
        db={db}
        blueprint={result.blueprint}
        metaVersion={result.metaVersion}
        attemptsUsed={result.attemptsUsed}
        metaReferences={result.metaReferences}
        showOpenInCustomButton
      />
    </div>
  );
}
