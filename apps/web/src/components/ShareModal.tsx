"use client";

import { useState } from "react";
import { Check, Copy, Link2, FileJson, FileText, X } from "lucide-react";
import {
  BuildInput,
  GameDatabase,
  SolverResult,
  encodeBuildToQuery,
  formatPlainTextBuildSummary,
} from "@deepwoken/shared";

interface ShareModalProps {
  build: BuildInput;
  solver: SolverResult;
  db: GameDatabase;
  onClose: () => void;
}

export function ShareModal({ build, solver, db, onClose }: ShareModalProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const token = encodeBuildToQuery(build);
  const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
  const shareUrl = `${origin}/builder?build=${encodeURIComponent(token)}`;
  const plainText = formatPlainTextBuildSummary(build, solver, db);
  const jsonExport = JSON.stringify(build, null, 2);

  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback for non-secure contexts
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Share Build"
    >
      <div className="dw-panel max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-serif-dw text-lg font-semibold text-[#c8ab6e]">
            Share &amp; Export Build
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#9ea89e] hover:text-[#e6dec8]"
            aria-label="Close share modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Shareable URL */}
        <div className="mt-4">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-xs font-medium text-[#c8ab6e]">
              <Link2 className="h-3.5 w-3.5" /> Compact Shareable URL
            </label>
            <button
              type="button"
              id="copy-share-url-btn"
              onClick={() => copy("url", shareUrl)}
              className="dw-btn-secondary flex items-center gap-1 px-2.5 py-1 text-xs"
            >
              {copiedKey === "url" ? <Check className="h-3.5 w-3.5 text-[#46b3a8]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === "url" ? "Copied" : "Copy Link"}</span>
            </button>
          </div>
          <input
            type="text"
            readOnly
            value={shareUrl}
            id="share-url-input"
            className="dw-input font-mono-dw mt-1.5 w-full px-3 py-2 text-xs text-[#46b3a8]"
          />
        </div>

        {/* Plain Text Summary */}
        <div className="mt-5">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-xs font-medium text-[#c8ab6e]">
              <FileText className="h-3.5 w-3.5" /> Plain-Text Discord / Forum Summary
            </label>
            <button
              type="button"
              onClick={() => copy("text", plainText)}
              className="dw-btn-secondary flex items-center gap-1 px-2.5 py-1 text-xs"
            >
              {copiedKey === "text" ? <Check className="h-3.5 w-3.5 text-[#46b3a8]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === "text" ? "Copied" : "Copy Summary"}</span>
            </button>
          </div>
          <pre className="dw-input font-mono-dw mt-1.5 max-h-44 overflow-auto p-3 text-[11px] leading-relaxed text-[#e6dec8]">
            {plainText}
          </pre>
        </div>

        {/* JSON Export */}
        <div className="mt-5">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-xs font-medium text-[#c8ab6e]">
              <FileJson className="h-3.5 w-3.5" /> Raw Build JSON
            </label>
            <button
              type="button"
              onClick={() => copy("json", jsonExport)}
              className="dw-btn-secondary flex items-center gap-1 px-2.5 py-1 text-xs"
            >
              {copiedKey === "json" ? <Check className="h-3.5 w-3.5 text-[#46b3a8]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === "json" ? "Copied" : "Copy JSON"}</span>
            </button>
          </div>
          <pre className="dw-input font-mono-dw mt-1.5 max-h-36 overflow-auto p-3 text-[11px] text-[#9ea89e]">
            {jsonExport}
          </pre>
        </div>
      </div>
    </div>
  );
}
