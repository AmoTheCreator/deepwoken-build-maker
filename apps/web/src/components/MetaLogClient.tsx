"use client";

import { useState } from "react";
import { ArrowRight, CheckCircle2, RefreshCw, ScrollText, Shield, Sparkles } from "lucide-react";
import { MetaStandardsStore, PatchHistoryRecord } from "@deepwoken/shared";

interface MetaLogClientProps {
  initialMeta: MetaStandardsStore;
  initialHistory: PatchHistoryRecord[];
}

const CATEGORY_BADGES: Record<string, string> = {
  Buff: "border-[#46b3a8]/70 bg-[#46b3a8]/15 text-[#8ae3d9]",
  Nerf: "border-[#b84a4a]/70 bg-[#b84a4a]/15 text-[#f0b4b4]",
  Rework: "border-[#c8ab6e]/70 bg-[#c8ab6e]/15 text-[#e8d5a8]",
  "Meta Rule": "border-[#c8ab6e]/50 bg-[#172320] text-[#c8ab6e]",
  Synergy: "border-[#5d9ec4]/70 bg-[#12222b] text-[#b9def2]",
};

export function MetaLogClient({ initialMeta, initialHistory }: MetaLogClientProps) {
  const [meta, setMeta] = useState<MetaStandardsStore>(initialMeta);
  const [history, setHistory] = useState<PatchHistoryRecord[]>(initialHistory);
  const [refreshing, setRefreshing] = useState(false);

  async function refresh() {
    setRefreshing(true);
    try {
      const res = await fetch("/api/data", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as {
          meta: MetaStandardsStore;
          history: PatchHistoryRecord[];
        };
        setMeta(data.meta);
        setHistory(data.history);
      }
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="dw-panel p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span
                id="meta-active-version"
                className="font-mono-dw border border-[#46b3a8]/60 bg-[#46b3a8]/15 px-2.5 py-0.5 text-xs font-semibold text-[#46b3a8]"
              >
                Active Meta {meta.version}
              </span>
              <span className="font-mono-dw text-xs text-[#9ea89e]">
                Last Synced: {new Date(meta.lastPatchedAt).toLocaleString("en-US")}
              </span>
            </div>
            <h1 className="font-serif-dw mt-2 text-2xl font-bold tracking-wider text-[#e6dec8] sm:text-3xl">
              WEEKLY META STANDARDS &amp; PATCH ARCHIVE
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#e6dec8]/90">{meta.summary}</p>
          </div>
          <button
            type="button"
            id="refresh-meta-btn"
            onClick={refresh}
            disabled={refreshing}
            className="dw-btn-secondary flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#c8ab6e] ${refreshing ? "animate-spin" : ""}`} />
            <span>Refresh Live Store</span>
          </button>
        </div>

        <div className="mt-4 border border-[#8a7141]/35 bg-[#0a100f]/80 px-4 py-2.5 text-xs text-[#9ea89e]">
          <strong className="text-[#c8ab6e]">Discord Bot &amp; Wiki Sync Pipeline:</strong> Updates arrive via Discord Announcement Channel Following (<code className="font-mono-dw text-[#46b3a8]">#patch-feed</code>) or the weekly Wiki Version History fallback, require admin approval in <code className="font-mono-dw text-[#46b3a8]">#admin-review</code>, and sync via HMAC-SHA256 signed <code className="font-mono-dw text-[#c8ab6e]">POST /api/admin/apply-patch</code>.
        </div>
      </section>

      {/* Active Meta Standards Injected into AI */}
      <section className="dw-panel p-5 sm:p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-serif-dw flex items-center gap-2 text-lg font-semibold text-[#c8ab6e]">
            <Sparkles className="h-4 w-4" /> Active Meta Standards ({meta.entries.length})
          </h2>
          <span className="text-xs text-[#9ea89e]">Injected into AI Strategist when &ldquo;Follow Latest Weekly Meta&rdquo; is enabled</span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {meta.entries.map((entry) => (
            <article key={entry.id} className="dw-subpanel p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                      CATEGORY_BADGES[entry.category] ?? CATEGORY_BADGES["Meta Rule"]
                    }`}
                  >
                    {entry.category}
                  </span>
                  <span className="font-mono-dw text-[10px] text-[#9ea89e]">{entry.patchVersion}</span>
                </div>
                <span className="font-mono-dw text-[10px] uppercase text-[#c8ab6e]">
                  {entry.impact} Impact
                </span>
              </div>
              <h3 className="font-serif-dw mt-2 text-sm font-bold text-[#e6dec8]">{entry.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#9ea89e]">{entry.summary}</p>
              <div className="mt-2.5 border-t border-[#8a7141]/25 pt-2 text-[11px] text-[#46b3a8]">
                <strong className="text-[#c8ab6e]">AI Guidance:</strong> {entry.guidanceForAI}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Approved Patch History & DB Diffs */}
      <section className="dw-panel p-5 sm:p-6">
        <h2 className="font-serif-dw flex items-center gap-2 text-lg font-semibold text-[#c8ab6e]">
          <ScrollText className="h-4 w-4" /> Approved Weekly Patch History ({history.length})
        </h2>

        <div className="mt-4 space-y-4">
          {history.map((rec) => (
            <article key={rec.id} className="border border-[#8a7141]/40 bg-[#0a100f]/80 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-dw border border-[#c8ab6e]/60 bg-[#c8ab6e]/15 px-2.5 py-0.5 text-xs font-bold text-[#c8ab6e]">
                    {rec.version}
                  </span>
                  <span className="inline-flex items-center gap-1 border border-[#46b3a8]/50 bg-[#46b3a8]/10 px-2 py-0.5 text-[11px] text-[#46b3a8]">
                    <CheckCircle2 className="h-3 w-3" />
                    {rec.mode === "all" ? "Approved & Synced All (DB + Meta)" : "Meta Notes Only"}
                  </span>
                  <span className="font-mono-dw text-[11px] text-[#9ea89e]">
                    Source: {rec.source} • Approved by {rec.approvedBy}
                  </span>
                </div>
                <span className="font-mono-dw text-[11px] text-[#9ea89e]">
                  {new Date(rec.appliedAt).toLocaleString("en-US")}
                </span>
              </div>

              <p className="mt-2.5 text-xs leading-relaxed text-[#e6dec8]">{rec.summary}</p>

              {/* Hard DB Patch Diffs */}
              {rec.appliedDbPatches.length > 0 && (
                <div className="mt-3">
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#c8ab6e]">
                    <Shield className="h-3.5 w-3.5" /> Structured Game DB Requirement Diffs ({rec.appliedDbPatches.length})
                  </div>
                  <div className="space-y-1.5">
                    {rec.appliedDbPatches.map((op, i) => (
                      <div
                        key={i}
                        className="flex flex-wrap items-center justify-between gap-2 border border-[#8a7141]/30 bg-[#111a18] px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-serif-dw font-semibold text-[#e6dec8]">{op.entityName}</span>{" "}
                          <span className="font-mono-dw text-[11px] text-[#9ea89e]">
                            ({op.entityType}.{op.field})
                          </span>
                          <div className="mt-0.5 text-[11px] italic text-[#9ea89e]">&ldquo;{op.sourceQuote}&rdquo;</div>
                        </div>
                        <div className="font-mono-dw flex items-center gap-2 text-xs">
                          <span className="text-[#d47272] line-through">
                            {JSON.stringify(op.previousValue ?? "—")}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 text-[#c8ab6e]" />
                          <span className="font-semibold text-[#46b3a8]">
                            {JSON.stringify(op.newValue)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Applied Meta Updates */}
              {rec.appliedMetaUpdates.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {rec.appliedMetaUpdates.map((mu) => (
                    <span
                      key={mu.id}
                      className={`border px-2 py-0.5 text-[11px] ${
                        CATEGORY_BADGES[mu.category] ?? CATEGORY_BADGES["Meta Rule"]
                      }`}
                    >
                      {mu.category}: {mu.title}
                    </span>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
