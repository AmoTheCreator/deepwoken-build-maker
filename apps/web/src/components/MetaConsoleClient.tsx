"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  ExternalLink,
  Hammer,
  Loader2,
  RefreshCw,
  ScrollText,
  Upload,
  Youtube,
} from "lucide-react";
import {
  BuildFocus,
  GameDatabase,
  MetaBuildSource,
  MetaIntelligenceReport,
  MetaSourcesConfig,
  MetaStandardsStore,
  PatchHistoryRecord,
  TalentPickTier,
  VerifiedMetaBuild,
  encodeBuildToQuery,
} from "@deepwoken/shared";

interface MetaConsoleClientProps {
  db: GameDatabase;
  initialBuilds: VerifiedMetaBuild[];
  initialIntelligence: MetaIntelligenceReport;
  sourcesConfig: MetaSourcesConfig;
  initialMeta: MetaStandardsStore;
  initialHistory: PatchHistoryRecord[];
}

type MetaTab = "builds" | "intelligence" | "training" | "patches";

const TIER_BADGE: Record<TalentPickTier, string> = {
  "S-Tier / Core": "border-[#5a9e96] bg-[#182927] text-[#8fd4cc]",
  "Strong Synergy": "border-[#9e9376] bg-[#282419] text-[#c4b282]",
  Situational: "border-[#48524b] bg-[#212824] text-[#e8e1cf]",
  "Filler / Avoid": "border-[#b55050]/70 bg-[#291717] text-[#e8a4a4]",
};

const SOURCE_LABEL: Record<MetaBuildSource, string> = {
  youtube: "YouTube",
  discord_feed: "Discord Feed",
  discord_inbox: "Discord Inbox",
  reddit: "r/deepwoken",
  community_paste: "Bulk Paste",
};

const SAMPLE_DISCORD_DUMP = `[Skipper Gripper PvE #diluvian-builds]
Updated Layer 2 & Diluvian Gran Sudaruska Wave 50: https://deepwoken.co/builder?id=sgDiluv26A
[Chime Sweats #pvp-meta]
Top 50 Chime Shadowcast Medium: https://deepwoken.co/builder?id=ladiShadMed1`;

export function MetaConsoleClient({
  db,
  initialBuilds,
  initialIntelligence,
  sourcesConfig,
  initialMeta,
  initialHistory,
}: MetaConsoleClientProps) {
  const router = useRouter();
  const [tab, setTab] = useState<MetaTab>("builds");
  const [builds, setBuilds] = useState<VerifiedMetaBuild[]>(initialBuilds);
  const [intel, setIntel] = useState<MetaIntelligenceReport>(initialIntelligence);
  const [meta, setMeta] = useState<MetaStandardsStore>(initialMeta);
  const [history, setHistory] = useState<PatchHistoryRecord[]>(initialHistory);

  // Filters for Verified Builds Library
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [focusFilter, setFocusFilter] = useState<string>("all");
  const [showStale, setShowStale] = useState(false);

  // Talent pick-rate focus selector
  const [minerFocus, setMinerFocus] = useState<"PvP" | "PvE">("PvP");

  // YouTube 30-day scrape state
  const [scrapingYt, setScrapingYt] = useState(false);
  const [ytFeedback, setYtFeedback] = useState<string | null>(null);

  // Bulk Paste Discord Dump state
  const [pasteText, setPasteText] = useState("");
  const [pasteSourceLabel, setPasteSourceLabel] = useState("Deepwoken Builder Discord");
  const [importingBulk, setImportingBulk] = useState(false);
  const [bulkFeedback, setBulkFeedback] = useState<string | null>(null);

  const [refreshing, setRefreshing] = useState(false);

  async function refreshAll() {
    setRefreshing(true);
    try {
      const [metaRes, dataRes] = await Promise.all([
        fetch("/api/meta/builds", { cache: "no-store" }),
        fetch("/api/data", { cache: "no-store" }),
      ]);
      if (metaRes.ok) {
        const m = (await metaRes.json()) as {
          verifiedBuilds: VerifiedMetaBuild[];
          intelligence: MetaIntelligenceReport;
        };
        setBuilds(m.verifiedBuilds);
        setIntel(m.intelligence);
      }
      if (dataRes.ok) {
        const d = (await dataRes.json()) as {
          meta: MetaStandardsStore;
          history: PatchHistoryRecord[];
        };
        setMeta(d.meta);
        setHistory(d.history);
      }
    } finally {
      setRefreshing(false);
    }
  }

  async function handleYoutubeScrape() {
    setScrapingYt(true);
    setYtFeedback(null);
    try {
      const res = await fetch("/api/meta/scrape-youtube", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ maxQueries: 5 }),
      });
      const data = (await res.json()) as {
        summary?: {
          mode: string;
          videosInspected: number;
          videosRejectedByFilter: number;
          added: number;
          duplicates: number;
          rejectedBySolver: number;
          notes: string;
        };
        intelligence?: MetaIntelligenceReport;
        verifiedBuilds?: VerifiedMetaBuild[];
        error?: string;
      };
      if (!res.ok) {
        setYtFeedback(data.error || "YouTube scrape failed.");
      } else if (data.summary) {
        setYtFeedback(
          `[${data.summary.mode}] Inspected ${data.summary.videosInspected} videos (${data.summary.videosRejectedByFilter} filtered out) → +${data.summary.added} added, ${data.summary.duplicates} dupes, ${data.summary.rejectedBySolver} rejected. ${data.summary.notes}`
        );
        if (data.intelligence) setIntel(data.intelligence);
        if (data.verifiedBuilds) setBuilds(data.verifiedBuilds);
      }
    } catch {
      setYtFeedback("Network error running YouTube scrape.");
    } finally {
      setScrapingYt(false);
    }
  }

  async function handleBulkImport() {
    if (!pasteText.trim()) return;
    setImportingBulk(true);
    setBulkFeedback(null);
    try {
      const res = await fetch("/api/meta/bulk-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawText: pasteText,
          sourceLabel: pasteSourceLabel,
          source: "community_paste",
        }),
      });
      const data = (await res.json()) as {
        extractedCount?: number;
        added?: number;
        duplicates?: number;
        rejected?: number;
        message?: string;
        intelligence?: MetaIntelligenceReport;
        verifiedBuilds?: VerifiedMetaBuild[];
        error?: string;
      };
      if (!res.ok) {
        setBulkFeedback(data.error || "Bulk import failed.");
      } else {
        setBulkFeedback(
          data.message ||
            `Extracted ${data.extractedCount ?? 0} deepwoken.co link(s): ${data.added ?? 0} added, ${data.duplicates ?? 0} duplicates skipped, ${data.rejected ?? 0} invalid/non-Power-20 rejected.`
        );
        if (data.intelligence) setIntel(data.intelligence);
        if (data.verifiedBuilds) setBuilds(data.verifiedBuilds);
      }
    } catch {
      setBulkFeedback("Network error during bulk paste import.");
    } finally {
      setImportingBulk(false);
    }
  }

  function loadVerifiedBuildInBuilder(b: VerifiedMetaBuild) {
    const token = encodeBuildToQuery({
      title: b.title,
      focus: b.category,
      raceId: b.raceId,
      originId: b.originId,
      weaponId: b.weapon,
      oathId: b.oath,
      attunements: b.attunements,
      murmurId: b.murmurId,
      bellId: b.bellId,
      enchantId: b.enchantId,
      outfitId: b.outfitId,
      boonIds: b.boonIds ?? ["steadfast", "autodidact"],
      flawIds: b.flawIds ?? ["simple", "vegetarian"],
      traits: b.traits,
      useShrineOfOrder: b.useShrineOfOrder,
      preShrineInvested: b.preShrineInvested,
      postShrineInvested: b.postShrineInvested,
      preShrineTalentIds: b.preShrineTalents,
      postShrineTalentIds: b.postShrineTalents,
      mantraIds: b.mantras,
    });
    router.push(`/?build=${encodeURIComponent(token)}`);
  }

  const filteredBuilds = useMemo(() => {
    return builds.filter((b) => {
      if (!showStale && b.stale) return false;
      if (sourceFilter !== "all") {
        if (sourceFilter === "discord") {
          if (b.source !== "discord_feed" && b.source !== "discord_inbox") return false;
        } else if (b.source !== sourceFilter) {
          return false;
        }
      }
      if (focusFilter !== "all" && b.category !== focusFilter) return false;
      return true;
    });
  }, [builds, showStale, sourceFilter, focusFilter]);

  const activeTiers = minerFocus === "PvE" ? intel.pveTalentTiers : intel.pvpTalentTiers;
  const youtubeCount = intel.sourceBreakdown.youtube ?? 0;
  const discordCount =
    (intel.sourceBreakdown.discord_feed ?? 0) +
    (intel.sourceBreakdown.discord_inbox ?? 0) +
    (intel.sourceBreakdown.community_paste ?? 0);
  const redditCount = intel.sourceBreakdown.reddit ?? 0;

  return (
    <div className="space-y-3">
      {/* Compact Header & KPI Strip */}
      <section className="dw-box p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span
                id="meta-active-version"
                className="font-mono-dw border border-[#5a9e96] bg-[#182927] px-2 py-0.5 text-[11px] font-semibold text-[#8fd4cc]"
              >
                Active Meta {meta.version}
              </span>
              <span className="font-mono-dw text-[11px] text-[#9aa49c]">
                Rolling {intel.windowDays}-Day Window • {intel.active30DayBuilds} Active / {intel.staleBuilds} Archived
              </span>
            </div>
            <h1 className="font-serif-dw mt-1.5 text-xl font-bold text-[#e8e1cf]">
              30-DAY META LIBRARY, IMPORTER &amp; AI TRAINING CONSOLE
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              id="trigger-youtube-scrape-btn"
              onClick={handleYoutubeScrape}
              disabled={scrapingYt}
              className="dw-btn-primary flex items-center gap-1.5 px-3 py-1.5 text-xs"
            >
              {scrapingYt ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Youtube className="h-3.5 w-3.5 text-[#e8a4a4]" />}
              <span>{scrapingYt ? "Scraping 30d YouTube..." : "Scrape 30-Day YouTube"}</span>
            </button>
            <a
              id="export-training-jsonl-btn"
              href="/api/meta/export-jsonl?split=train"
              download="deepwoken_meta_train.jsonl"
              className="dw-btn-teal flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Training JSONL</span>
            </a>
            <button
              type="button"
              id="refresh-meta-btn"
              onClick={refreshAll}
              disabled={refreshing}
              className="dw-btn-secondary flex items-center gap-1 px-2.5 py-1.5 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-[#c4b282] ${refreshing ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Metrics Strip */}
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
          <div className="dw-subpanel p-2">
            <div className="text-[10px] uppercase text-[#9aa49c]">Active 30d Builds</div>
            <div className="font-mono-dw text-lg font-bold text-[#e8e1cf]">{intel.active30DayBuilds}</div>
          </div>
          <div className="dw-subpanel p-2">
            <div className="text-[10px] uppercase text-[#9aa49c]">YouTube Priority</div>
            <div className="font-mono-dw text-lg font-bold text-[#e8a4a4]">{youtubeCount}</div>
          </div>
          <div className="dw-subpanel p-2">
            <div className="text-[10px] uppercase text-[#9aa49c]">Discord &amp; Paste</div>
            <div className="font-mono-dw text-lg font-bold text-[#5a9e96]">{discordCount}</div>
          </div>
          <div className="dw-subpanel p-2">
            <div className="text-[10px] uppercase text-[#9aa49c]">PvP / PvE Split</div>
            <div className="font-mono-dw text-lg font-bold text-[#c4b282]">
              {intel.focusBreakdown.PvP} / {intel.focusBreakdown.PvE}
            </div>
          </div>
          <div className="dw-subpanel p-2">
            <div className="text-[10px] uppercase text-[#9aa49c]">Mined Stat Cores</div>
            <div className="font-mono-dw text-lg font-bold text-[#e8e1cf]">{intel.statCores.length}</div>
          </div>
        </div>

        {ytFeedback && (
          <div id="youtube-scrape-feedback" className="mt-3 border border-[#5a9e96] bg-[#182927] px-3 py-2 text-xs text-[#b7e4de]">
            {ytFeedback}
          </div>
        )}

        {/* Section Tabs */}
        <div className="mt-4 flex flex-wrap gap-1 border-b border-[#3a433d]">
          {(
            [
              { id: "builds", label: `Verified Builds & Importer (${intel.active30DayBuilds})`, icon: Database },
              { id: "intelligence", label: "Talent Pick-Rates & Stat Cores", icon: BarChart3 },
              { id: "training", label: "AI Fine-Tuning (QLoRA)", icon: Cpu },
              { id: "patches", label: `Weekly Patch Log (${history.length})`, icon: ScrollText },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                id={`meta-tab-${t.id}`}
                onClick={() => setTab(t.id)}
                className={`-mb-px flex items-center gap-1.5 border border-b-0 px-3 py-1.5 text-xs font-medium ${
                  active
                    ? "border-[#9e9376] bg-[#212824] text-[#c4b282]"
                    : "border-transparent text-[#9aa49c] hover:text-[#e8e1cf]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* =================================================================== */}
      {/* TAB 1: VERIFIED 30-DAY BUILDS & BULK DISCORD IMPORTER               */}
      {/* =================================================================== */}
      {tab === "builds" && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          {/* Left 4 cols: Bulk Paste Discord / Text Dump Importer */}
          <section className="dw-box p-3.5 lg:col-span-4">
            <div className="flex items-center justify-between border-b border-[#3a433d] pb-1.5">
              <h2 className="font-serif-dw flex items-center gap-1.5 text-xs font-bold uppercase text-[#c4b282]">
                <Upload className="h-3.5 w-3.5" /> Bulk Paste Discord / Text Dump
              </h2>
              <button
                type="button"
                id="load-sample-discord-dump-btn"
                onClick={() => setPasteText(SAMPLE_DISCORD_DUMP)}
                className="text-[10px] text-[#5a9e96] hover:underline"
              >
                Load Sample
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-[#9aa49c]">
              Paste chat blocks from Deepwoken build Discords, raw <code className="font-mono-dw text-[#5a9e96]">deepwoken.co/builder?id=...</code> links, or{" "}
              <strong className="text-[#e8e1cf]">DiscordChatExporter JSON</strong>. Each build is validated through{" "}
              <code className="font-mono-dw text-[#c4b282]">solver.ts</code> (Power 20) and immediately recomputes talent pick-rates.
            </p>

            <div className="mt-2.5">
              <label className="block text-[10px] uppercase text-[#9aa49c]">Server / Creator Label</label>
              <input
                type="text"
                value={pasteSourceLabel}
                onChange={(e) => setPasteSourceLabel(e.target.value)}
                className="dw-input mt-0.5 w-full px-2.5 py-1 text-xs"
              />
            </div>

            <textarea
              id="bulk-paste-textarea"
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={7}
              placeholder="Paste Discord messages, https://deepwoken.co/builder?id=..., or DiscordChatExporter JSON..."
              className="dw-input font-mono-dw mt-2 w-full p-2 text-[11px]"
            />

            <button
              type="button"
              id="bulk-import-submit-btn"
              onClick={handleBulkImport}
              disabled={importingBulk || !pasteText.trim()}
              className="dw-btn-primary mt-2 w-full py-1.5 text-xs"
            >
              {importingBulk ? "Extracting & Validating..." : "Extract, Validate & Ingest Builds"}
            </button>

            {bulkFeedback && (
              <div
                id="bulk-import-feedback"
                className="mt-2.5 border border-[#5a9e96] bg-[#182927] px-2.5 py-2 text-[11px] text-[#b7e4de]"
              >
                {bulkFeedback}
              </div>
            )}

            {/* Priority Creators Summary */}
            <div className="mt-4 border-t border-[#3a433d] pt-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9aa49c]">
                Curated Priority Creators ({sourcesConfig.priorityChannels.length})
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {sourcesConfig.priorityChannels.map((ch) => (
                  <span
                    key={ch.handle}
                    className={`border px-1.5 py-0.5 text-[10px] ${
                      ch.focus === "PvE"
                        ? "border-[#5a9e96]/50 bg-[#182927] text-[#a6dfd8]"
                        : "border-[#9e9376]/50 bg-[#282419] text-[#c4b282]"
                    }`}
                  >
                    {ch.handle} ({ch.focus})
                  </span>
                ))}
              </div>
            </div>
          </section>

          {/* Right 8 cols: Verified 30-Day Builds Browser */}
          <section className="dw-box p-3.5 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a433d] pb-2">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ["all", "All Sources"],
                    ["youtube", "YouTube"],
                    ["discord", "Discord"],
                    ["reddit", "Reddit"],
                    ["community_paste", "Bulk Paste"],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setSourceFilter(val)}
                    className={`border px-2 py-0.5 text-[11px] ${
                      sourceFilter === val
                        ? "border-[#9e9376] bg-[#282419] text-[#e8e1cf]"
                        : "border-[#3c453f] bg-[#131816] text-[#9aa49c]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={focusFilter}
                  onChange={(e) => setFocusFilter(e.target.value)}
                  className="dw-select px-2 py-0.5 text-[11px]"
                  aria-label="Filter by build focus"
                >
                  <option value="all">All Focuses</option>
                  <option value="PvP">PvP</option>
                  <option value="PvE">PvE</option>
                  <option value="Hybrid">Hybrid</option>
                </select>
                <label className="flex cursor-pointer items-center gap-1 text-[11px] text-[#9aa49c]">
                  <input
                    type="checkbox"
                    checked={showStale}
                    onChange={(e) => setShowStale(e.target.checked)}
                    className="accent-[#9e9376]"
                  />
                  <span>Show &gt;30d Archived</span>
                </label>
              </div>
            </div>

            <div className="mt-2.5 max-h-[620px] space-y-2 overflow-y-auto pr-1">
              {filteredBuilds.map((b) => {
                const weapon = db.weapons.find((w) => w.id === b.weapon);
                const oath = db.oaths.find((o) => o.id === b.oath);
                return (
                  <article
                    key={b.buildId}
                    className={`border p-2.5 ${
                      b.stale
                        ? "border-[#3c453f] bg-[#151817] opacity-65"
                        : "border-[#3c453f] bg-[#161b18] hover:border-[#9e9376]"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`font-mono-dw border px-1.5 py-0 text-[10px] uppercase ${
                              b.source === "youtube"
                                ? "border-[#b55050]/70 bg-[#291717] text-[#e8b4b4]"
                                : b.source.startsWith("discord")
                                ? "border-[#5a9e96]/70 bg-[#182927] text-[#a6dfd8]"
                                : "border-[#9e9376]/60 bg-[#282419] text-[#c4b282]"
                            }`}
                          >
                            {SOURCE_LABEL[b.source]}
                          </span>
                          <span className="font-mono-dw border border-[#48524b] bg-[#1b211e] px-1.5 py-0 text-[10px] text-[#e8e1cf]">
                            {b.category}
                          </span>
                          <span className="font-mono-dw text-[10px] text-[#9aa49c]">
                            {b.creatorOrServer} • w={b.trustWeight}x
                          </span>
                          {b.stale && (
                            <span className="font-mono-dw border border-[#b55050] px-1 text-[9px] text-[#e8a4a4]">
                              STALE &gt;30d
                            </span>
                          )}
                        </div>
                        <h3 className="font-serif-dw mt-1 text-sm font-bold text-[#e8e1cf]">{b.title}</h3>
                        <div className="font-mono-dw mt-0.5 text-[11px] text-[#c4b282]">
                          {oath?.name ?? b.oath} • {weapon?.name ?? b.weapon} •{" "}
                          {b.attunements.length ? b.attunements.join("/") : "Attunementless"} • {b.pointsUsed}/330 pts
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <a
                          href={b.builderUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="dw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[10px] text-[#5a9e96]"
                        >
                          <span>deepwoken.co</span>
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => loadVerifiedBuildInBuilder(b)}
                          className="dw-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-[10px]"
                        >
                          <Hammer className="h-2.5 w-2.5" />
                          <span>Load in Builder</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: MINED TALENT PICK-RATES & DYNAMIC PRE-SHRINE STAT CORES      */}
      {/* =================================================================== */}
      {tab === "intelligence" && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          {/* Left 7 cols: Weighted Talent Pick-Rates */}
          <section className="dw-box p-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a433d] pb-2">
              <h2 className="font-serif-dw text-sm font-bold uppercase text-[#c4b282]">
                Auto-Mined Talent Pick-Rates (Last {intel.windowDays} Days)
              </h2>
              <div className="flex gap-1">
                {(["PvP", "PvE"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    id={`miner-focus-${f.toLowerCase()}`}
                    onClick={() => setMinerFocus(f)}
                    className={`border px-2.5 py-0.5 text-xs ${
                      minerFocus === f
                        ? "border-[#5a9e96] bg-[#182927] text-[#e8e1cf]"
                        : "border-[#3c453f] bg-[#131816] text-[#9aa49c]"
                    }`}
                  >
                    {f} Meta
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-2.5 max-h-[560px] overflow-y-auto border border-[#3c453f]">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#161b18] text-[10px] uppercase tracking-wider text-[#9aa49c]">
                  <tr className="border-b border-[#3c453f]">
                    <th className="px-2.5 py-1.5">Talent</th>
                    <th className="px-2 py-1.5">Tier</th>
                    <th className="px-2 py-1.5 text-right">Cond. Pick %</th>
                    <th className="px-2.5 py-1.5 text-right">Picked / Elig.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#252d28]">
                  {activeTiers.slice(0, 35).map((row) => (
                    <tr key={row.talentId} className="bg-[#1b211e] hover:bg-[#212824]">
                      <td className="px-2.5 py-1.5 font-medium text-[#e8e1cf]">
                        {row.talentName}{" "}
                        <span className="text-[10px] text-[#9aa49c]">({row.category})</span>
                      </td>
                      <td className="px-2 py-1.5">
                        <span className={`font-mono-dw border px-1.5 py-0.5 text-[10px] ${TIER_BADGE[row.tier]}`}>
                          {row.tier}
                        </span>
                      </td>
                      <td className="font-mono-dw px-2 py-1.5 text-right font-bold text-[#c4b282]">
                        {Math.round(row.conditionalPickRate * 100)}%
                      </td>
                      <td className="font-mono-dw px-2.5 py-1.5 text-right text-[#9aa49c]">
                        {row.pickedCount} / {row.eligibleCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Right 5 cols: Dynamically Mined Pre-Shrine Stat Cores */}
          <section className="dw-box p-4 lg:col-span-5">
            <h2 className="font-serif-dw border-b border-[#3a433d] pb-2 text-sm font-bold uppercase text-[#5a9e96]">
              Dynamically Mined Pre-Shrine Stat Cores
            </h2>
            <p className="mt-1.5 text-xs text-[#9aa49c]">
              Clustered automatically from active 30-day verified builds and exposed to the AI via{" "}
              <code className="font-mono-dw text-[#c4b282]">get_meta_stat_cores()</code>.
            </p>
            <div className="mt-3 space-y-2.5">
              {intel.statCores.map((core) => (
                <div key={core.id} className="dw-subpanel p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-serif-dw text-xs font-bold text-[#e8e1cf]">{core.label}</span>
                    <span className="font-mono-dw text-[10px] text-[#5a9e96]">
                      {core.frequency} builds (w={core.weightedScore})
                    </span>
                  </div>
                  <div className="font-mono-dw mt-1.5 text-[11px] text-[#c4b282]">
                    Pre: {Object.entries(core.preShrineCore).map(([k, v]) => `${v} ${k}`).join(" / ")}
                  </div>
                  <div className="font-mono-dw mt-0.5 text-[11px] text-[#9aa49c]">
                    Typical Post: {Object.entries(core.typicalPostShrine).map(([k, v]) => `${v} ${k}`).join(" / ")}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {core.commonTalents.map((tid) => (
                      <span
                        key={tid}
                        className="border border-[#3c453f] bg-[#131816] px-1.5 py-0 text-[10px] text-[#e8e1cf]"
                      >
                        {db.talents.find((t) => t.id === tid)?.name ?? tid}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: AI FINE-TUNING CONSOLE (LAYER C — QLoRA + OLLAMA)            */}
      {/* =================================================================== */}
      {tab === "training" && (
        <section className="dw-box space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#3a433d] pb-3">
            <div>
              <h2 className="font-serif-dw text-base font-bold uppercase text-[#c4b282]">
                QLoRA Fine-Tuning Dataset &amp; Ollama Export Pipeline
              </h2>
              <p className="mt-1 text-xs text-[#9aa49c]">
                Every exported JSONL pair is deterministically validated against <code className="font-mono-dw text-[#5a9e96]">solver.ts</code> before export.
              </p>
            </div>
            <div className="flex gap-2">
              <a
                href="/api/meta/export-jsonl?split=train"
                download="deepwoken_meta_train.jsonl"
                className="dw-btn-primary flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Train JSONL</span>
              </a>
              <a
                href="/api/meta/export-jsonl?split=val"
                download="deepwoken_meta_val.jsonl"
                className="dw-btn-secondary flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5 text-[#5a9e96]" />
                <span>Download Val JSONL</span>
              </a>
            </div>
          </div>

          {/* Dataset Readiness Meter */}
          <div className="dw-subpanel p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#e8e1cf]">Dataset Readiness Meter</span>
              <span className="font-mono-dw text-[#5a9e96]">
                {intel.active30DayBuilds} verified 30-day builds ready (Last mined:{" "}
                {new Date(intel.computedAt).toLocaleString("en-US")})
              </span>
            </div>
            <div className="mt-2 h-2 w-full bg-[#111513]">
              <div
                className="h-full bg-[#5a9e96]"
                style={{ width: `${Math.min(100, Math.round((intel.active30DayBuilds / 50) * 100))}%` }}
              />
            </div>
            <div className="font-mono-dw mt-2 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
              <div>YouTube: <strong className="text-[#e8e1cf]">{youtubeCount}</strong></div>
              <div>Discord/Paste: <strong className="text-[#e8e1cf]">{discordCount}</strong></div>
              <div>Reddit: <strong className="text-[#e8e1cf]">{redditCount}</strong></div>
              <div>PvP / PvE / Hybrid: <strong className="text-[#c4b282]">{intel.focusBreakdown.PvP} / {intel.focusBreakdown.PvE} / {intel.focusBreakdown.Hybrid}</strong></div>
            </div>
          </div>

          {/* Unsloth 4-bit QLoRA + Ollama Instructions */}
          <div className="dw-subpanel p-3.5">
            <div className="font-serif-dw text-xs font-bold uppercase text-[#c4b282]">
              Train Local 7B–8B Model (8–12 GB VRAM) &amp; Deploy to Ollama
            </div>
            <pre className="dw-input font-mono-dw mt-2 overflow-x-auto p-3 text-[11px] leading-relaxed text-[#e8e1cf]">
{`# 1. Harvest fresh 30-day builds & export verified JSONL pairs
npm run scrape:youtube
npm run export:training

# 2. Run Unsloth 4-bit QLoRA fine-tuning (Qwen2.5-7B-Instruct or Qwen3-8B)
python3 scripts/train-lora.py --model unsloth/Qwen2.5-7B-Instruct-bnb-4bit --epochs 3

# 3. Create quantized local Ollama model from generated Modelfile
ollama create deepwoken-meta-builder -f data/training/output/Modelfile

# 4. Point .env.local at your fine-tuned Deepwoken strategist
AI_PROVIDER=ollama
AI_BASE_URL=http://localhost:11434/v1
AI_MODEL=deepwoken-meta-builder
MOCK_AI=false`}
            </pre>
          </div>
        </section>
      )}

      {/* =================================================================== */}
      {/* TAB 4: WEEKLY DISCORD PATCH-NOTE ARCHIVE & META STANDARDS           */}
      {/* =================================================================== */}
      {tab === "patches" && (
        <div className="space-y-3">
          <section className="dw-box p-4">
            <h2 className="font-serif-dw text-sm font-bold uppercase text-[#c4b282]">
              Active Weekly Meta Standards ({meta.entries.length})
            </h2>
            <div className="mt-2.5 grid grid-cols-1 gap-2 md:grid-cols-2">
              {meta.entries.map((entry) => (
                <div key={entry.id} className="dw-subpanel p-3">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-mono-dw uppercase text-[#5a9e96]">
                      {entry.category} • {entry.patchVersion}
                    </span>
                    <span className="font-mono-dw text-[#c4b282]">{entry.impact} Impact</span>
                  </div>
                  <div className="font-serif-dw mt-1 text-xs font-bold text-[#e8e1cf]">{entry.title}</div>
                  <p className="mt-1 text-[11px] text-[#9aa49c]">{entry.summary}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="dw-box p-4">
            <h2 className="font-serif-dw text-sm font-bold uppercase text-[#c4b282]">
              Approved Weekly Patch History ({history.length})
            </h2>
            <div className="mt-2.5 space-y-2.5">
              {history.map((rec) => (
                <article key={rec.id} className="dw-subpanel p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-dw border border-[#9e9376] bg-[#282419] px-2 py-0.5 font-bold text-[#c4b282]">
                        {rec.version}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#5a9e96]">
                        <CheckCircle2 className="h-3 w-3" />
                        {rec.mode === "all" ? "DB + Meta Synced" : "Meta Only"}
                      </span>
                      <span className="font-mono-dw text-[11px] text-[#9aa49c]">
                        {rec.source} • {rec.approvedBy}
                      </span>
                    </div>
                    <span className="font-mono-dw text-[10px] text-[#9aa49c]">
                      {new Date(rec.appliedAt).toLocaleString("en-US")}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#e8e1cf]">{rec.summary}</p>
                  {rec.appliedDbPatches.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {rec.appliedDbPatches.map((op, i) => (
                        <div
                          key={i}
                          className="font-mono-dw flex items-center justify-between border border-[#3c453f] bg-[#131816] px-2.5 py-1 text-[11px]"
                        >
                          <span className="text-[#e8e1cf]">
                            {op.entityName} ({op.entityType}.{op.field})
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span className="text-[#b55050] line-through">{JSON.stringify(op.previousValue ?? "—")}</span>
                            <ArrowRight className="h-3 w-3 text-[#c4b282]" />
                            <span className="text-[#5a9e96]">{JSON.stringify(op.newValue)}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
