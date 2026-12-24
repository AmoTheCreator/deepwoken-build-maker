"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Check,
  Copy,
  Download,
  Hammer,
  RotateCcw,
  ScrollText,
  Share2,
  Sparkles,
  X,
} from "lucide-react";
import {
  BuildInput,
  decodeBuildFromQuery,
  encodeBuildToQuery,
  formatPlainTextBuildSummary,
} from "@deepwoken/shared";
import { useBuilderSession } from "./BuilderSessionContext";
import { ShareModal } from "./ShareModal";

interface NavbarProps {
  metaVersion: string;
  active30DayBuilds: number;
}

const NAV_TABS = [
  { href: "/", label: "Builder", icon: Hammer },
  { href: "/ai", label: "AI Generator", icon: Sparkles },
  { href: "/meta", label: "Meta & Training", icon: ScrollText },
];

export function Navbar({ metaVersion, active30DayBuilds }: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    db,
    build,
    setBuild,
    solver,
    resetBuild,
    shareOpen,
    setShareOpen,
    importOpen,
    setImportOpen,
  } = useBuilderSession();

  const [importInput, setImportInput] = useState("");
  const [importLoading, setImportLoading] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const overBudget = solver.pointsUsed > solver.maxBudget;

  async function handleCopySummary() {
    const summary = formatPlainTextBuildSummary(build, solver, db);
    try {
      await navigator.clipboard.writeText(summary);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = summary;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 1600);
  }

  async function handleImportSubmit() {
    setImportError(null);
    const trimmed = importInput.trim();
    if (!trimmed) {
      setImportError("Paste a https://deepwoken.co/builder?id=... link, share URL, or build JSON.");
      return;
    }

    // 1. Check deepwoken.co/builder?id=... OR bare build ID
    const isDeepwokenCo =
      trimmed.includes("deepwoken.co/builder") ||
      (/^[A-Za-z0-9_-]{5,24}$/.test(trimmed) && !decodeBuildFromQuery(trimmed));

    if (isDeepwokenCo) {
      setImportLoading(true);
      try {
        const res = await fetch(`/api/deepwoken/import?url=${encodeURIComponent(trimmed)}`);
        const data = (await res.json()) as {
          ok?: boolean;
          build?: BuildInput;
          error?: string;
        };
        if (!res.ok || !data.build) {
          setImportError(data.error || "Failed to fetch deepwoken.co build.");
          return;
        }
        setBuild(data.build);
        setImportOpen(false);
        setImportInput("");
        if (pathname !== "/") router.push("/");
      } catch {
        setImportError("Network error while importing deepwoken.co build.");
      } finally {
        setImportLoading(false);
      }
      return;
    }

    // 2. Compact share URL (?build=...)
    try {
      if (trimmed.includes("build=")) {
        const url = new URL(trimmed.startsWith("http") ? trimmed : `https://local.test/${trimmed}`);
        const token = url.searchParams.get("build");
        const decoded = token ? decodeBuildFromQuery(token) : null;
        if (decoded) {
          setBuild(decoded);
          setImportOpen(false);
          setImportInput("");
          if (pathname !== "/") router.push(`/?build=${encodeURIComponent(token!)}`);
          return;
        }
      }

      // 3. Raw BuildInput JSON
      if (trimmed.startsWith("{")) {
        const parsed = JSON.parse(trimmed) as BuildInput;
        if (parsed && parsed.weaponId && parsed.raceId) {
          setBuild(parsed);
          setImportOpen(false);
          setImportInput("");
          if (pathname !== "/") router.push(`/?build=${encodeURIComponent(encodeBuildToQuery(parsed))}`);
          return;
        }
      }

      // 4. Bare compact token
      const bare = decodeBuildFromQuery(trimmed);
      if (bare) {
        setBuild(bare);
        setImportOpen(false);
        setImportInput("");
        if (pathname !== "/") router.push(`/?build=${encodeURIComponent(trimmed)}`);
        return;
      }

      setImportError("Unrecognized link or JSON. Paste a deepwoken.co/builder?id=... link, share URL, or build JSON.");
    } catch {
      setImportError("Invalid JSON or share link.");
    }
  }

  return (
    <>
      <header className="sticky top-0 z-40 h-12 border-b border-[#48524b] bg-[#141917]">
        <div className="mx-auto flex h-full max-w-[1600px] items-center justify-between gap-2 px-3">
          {/* Left: Compact Emblem + Editable Build Name + Live Power/Budget */}
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href="/"
              className="flex h-7 w-7 shrink-0 items-center justify-center border border-[#9e9376] bg-[#1b211e]"
              title={`Deepwoken Builder (${metaVersion} • ${active30DayBuilds} 30-day meta builds)`}
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 text-[#c4b282]" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M12 2L15 9L22 12L15 15L12 22L9 15L2 12L9 9L12 2Z" />
                <circle cx="12" cy="12" r="2" fill="#5a9e96" stroke="none" />
              </svg>
            </Link>

            <input
              id="topbar-build-name"
              type="text"
              value={build.title}
              onChange={(e) => setBuild((prev) => ({ ...prev, title: e.target.value }))}
              aria-label="Build Name"
              className="font-serif-dw w-36 truncate border-b border-transparent bg-transparent px-1 py-0.5 text-xs font-semibold text-[#e8e1cf] focus:border-[#9e9376] focus:outline-none sm:w-48 md:w-56"
            />

            <div
              id="topbar-power-budget"
              className={`font-mono-dw hidden items-center gap-1.5 border px-2 py-0.5 text-[11px] sm:flex ${
                overBudget
                  ? "border-[#b55050] bg-[#2a1717] text-[#e8a4a4]"
                  : "border-[#48524b] bg-[#1b211e] text-[#c4b282]"
              }`}
            >
              <span className="text-[#e8e1cf]">Power {solver.finalPower}</span>
              <span className="text-[#48524b]">|</span>
              <span>
                {solver.pointsUsed} / {solver.maxBudget} pts
              </span>
            </div>
          </div>

          {/* Center: Compact Page Tabs */}
          <nav className="flex items-center gap-1" aria-label="Main navigation">
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = pathname === tab.href;
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  id={`nav-tab-${tab.href === "/" ? "builder" : tab.href.slice(1)}`}
                  className={`flex items-center gap-1.5 border px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "border-[#9e9376] bg-[#212824] text-[#e8e1cf]"
                      : "border-transparent text-[#9aa49c] hover:border-[#48524b] hover:bg-[#1b211e] hover:text-[#e8e1cf]"
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? "text-[#c4b282]" : "text-[#9aa49c]"}`} />
                  <span>{tab.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Right: Utility Buttons */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              id="nav-import-deepwoken-btn"
              onClick={() => setImportOpen(true)}
              className="dw-btn-secondary flex items-center gap-1 px-2 py-1 text-[11px]"
              title="Import deepwoken.co/builder?id=... link or build JSON"
            >
              <Download className="h-3 w-3 text-[#5a9e96]" />
              <span className="hidden xl:inline">Import deepwoken.co</span>
              <span className="xl:hidden">Import</span>
            </button>

            <button
              type="button"
              id="nav-share-url-btn"
              onClick={() => setShareOpen(true)}
              className="dw-btn-secondary flex items-center gap-1 px-2 py-1 text-[11px]"
              title="Share compact URL"
            >
              <Share2 className="h-3 w-3 text-[#c4b282]" />
              <span className="hidden lg:inline">Share URL</span>
            </button>

            <button
              type="button"
              id="nav-export-summary-btn"
              onClick={handleCopySummary}
              className="dw-btn-secondary hidden items-center gap-1 px-2 py-1 text-[11px] md:flex"
              title="Copy plain-text build summary"
            >
              {copiedSummary ? (
                <Check className="h-3 w-3 text-[#5a9e96]" />
              ) : (
                <Copy className="h-3 w-3 text-[#9aa49c]" />
              )}
              <span>{copiedSummary ? "Copied" : "Export Summary"}</span>
            </button>

            <button
              type="button"
              id="nav-reset-build-btn"
              onClick={() => {
                resetBuild();
                if (pathname !== "/") router.push("/");
              }}
              className="dw-btn-secondary flex items-center gap-1 px-2 py-1 text-[11px] text-[#9aa49c] hover:text-[#e8e1cf]"
              title="Reset build to blank slate"
            >
              <RotateCcw className="h-3 w-3" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          </div>
        </div>
      </header>

      {/* Import deepwoken.co Link / Share URL Modal */}
      {importOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Import deepwoken.co Build"
        >
          <div className="dw-box w-full max-w-lg p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-serif-dw text-sm font-bold uppercase tracking-wider text-[#c4b282]">
                Import deepwoken.co Link or Build JSON
              </h2>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="p-1 text-[#9aa49c] hover:text-[#e8e1cf]"
                aria-label="Close import modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1.5 text-xs text-[#9aa49c]">
              Paste any <code className="font-mono-dw text-[#5a9e96]">https://deepwoken.co/builder?id=...</code> link (fetches{" "}
              <code className="font-mono-dw text-[#c4b282]">api.deepwoken.co/build</code>), a shareable URL, or exported build JSON.
            </p>
            <input
              id="import-deepwoken-input"
              type="text"
              value={importInput}
              onChange={(e) => setImportInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleImportSubmit()}
              placeholder="https://deepwoken.co/builder?id=sgDiluv26A"
              className="dw-input font-mono-dw mt-3 w-full px-3 py-2 text-xs"
            />
            <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-[#9aa49c]">
              <span>Quick try:</span>
              {[
                { id: "sgDiluv26A", label: "Skipper Diluvian" },
                { id: "ladiShadMed1", label: "ladithebess Chime" },
                { id: "keiitoRailSH", label: "Keiito Silentheart" },
              ].map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => setImportInput(`https://deepwoken.co/builder?id=${ex.id}`)}
                  className="border border-[#48524b] bg-[#131816] px-2 py-0.5 text-[10px] text-[#5a9e96] hover:border-[#9e9376]"
                >
                  {ex.label} ({ex.id})
                </button>
              ))}
            </div>
            {importError && (
              <div className="mt-2.5 border border-[#b55050] bg-[#2a1717] px-3 py-1.5 text-xs text-[#e8a4a4]">
                {importError}
              </div>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="dw-btn-secondary px-3 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                id="confirm-import-deepwoken-btn"
                onClick={handleImportSubmit}
                disabled={importLoading}
                className="dw-btn-primary px-4 py-1.5 text-xs"
              >
                {importLoading ? "Fetching..." : "Load into Builder"}
              </button>
            </div>
          </div>
        </div>
      )}

      {shareOpen && (
        <ShareModal build={build} solver={solver} db={db} onClose={() => setShareOpen(false)} />
      )}
    </>
  );
}
