"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { BookOpen, Hammer, ScrollText, Share2, Sparkles, X } from "lucide-react";
import { decodeBuildFromQuery, encodeBuildToQuery } from "@deepwoken/shared";

interface NavbarProps {
  metaVersion: string;
  lastPatchedAt: string;
}

const NAV_ITEMS = [
  { href: "/", label: "AI Builder", icon: Sparkles },
  { href: "/builder", label: "Custom Designer", icon: Hammer },
  { href: "/codex", label: "Wiki & Codex", icon: BookOpen },
  { href: "/meta", label: "Meta & Patch Log", icon: ScrollText },
];

export function Navbar({ metaVersion, lastPatchedAt }: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [importOpen, setImportOpen] = useState(false);
  const [importInput, setImportInput] = useState("");
  const [importError, setImportError] = useState<string | null>(null);

  const formattedDate = lastPatchedAt
    ? new Date(lastPatchedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })
    : "Live";

  function handleImportSubmit() {
    setImportError(null);
    const trimmed = importInput.trim();
    if (!trimmed) {
      setImportError("Paste a Deepwoken Forge share URL, query token, or exported build JSON.");
      return;
    }

    try {
      // Case 1: Full URL with ?build=...
      if (trimmed.includes("build=")) {
        const url = new URL(trimmed.startsWith("http") ? trimmed : `https://local.test/${trimmed}`);
        const token = url.searchParams.get("build");
        if (token && decodeBuildFromQuery(token)) {
          setImportOpen(false);
          setImportInput("");
          router.push(`/builder?build=${encodeURIComponent(token)}`);
          return;
        }
      }

      // Case 2: Raw JSON BuildInput
      if (trimmed.startsWith("{")) {
        const parsed = JSON.parse(trimmed);
        if (parsed && parsed.weaponId && parsed.raceId) {
          const token = encodeBuildToQuery(parsed);
          setImportOpen(false);
          setImportInput("");
          router.push(`/builder?build=${encodeURIComponent(token)}`);
          return;
        }
      }

      // Case 3: Compact base64url query token directly
      if (decodeBuildFromQuery(trimmed)) {
        setImportOpen(false);
        setImportInput("");
        router.push(`/builder?build=${encodeURIComponent(trimmed)}`);
        return;
      }

      setImportError("Could not parse build data. Paste a valid share URL, token, or JSON export.");
    } catch {
      setImportError("Invalid build JSON or share link.");
    }
  }

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[#8a7141]/50 bg-[#0a100f]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          {/* Emblem & Title */}
          <Link href="/" className="group flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center border border-[#c8ab6e]/70 bg-[#172320] shadow-[inset_0_0_8px_rgba(200,171,110,0.18)] transition-colors group-hover:border-[#e6dec8]">
              <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#c8ab6e]" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M12 2L14.8 9.2L22 12L14.8 14.8L12 22L9.2 14.8L2 12L9.2 9.2L12 2Z" />
                <circle cx="12" cy="12" r="2.2" fill="#46b3a8" stroke="none" />
              </svg>
            </div>
            <div>
              <div className="font-serif-dw text-base font-bold tracking-[0.12em] text-[#e6dec8] sm:text-lg">
                DEEPWOKEN FORGE
              </div>
              <div className="text-[11px] tracking-wider text-[#9ea89e]">
                SHRINE OF ORDER &amp; AI ARCHIVIST
              </div>
            </div>
          </Link>

          {/* Navigation Tabs */}
          <nav className="flex flex-wrap items-center gap-1" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2 border px-3 py-1.5 text-xs font-medium tracking-wide transition-all sm:text-sm ${
                    active
                      ? "border-[#c8ab6e] bg-[#172320] text-[#e6dec8] shadow-[inset_0_-2px_0_#c8ab6e]"
                      : "border-transparent text-[#9ea89e] hover:border-[#8a7141]/40 hover:bg-[#111a18] hover:text-[#e6dec8]"
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? "text-[#c8ab6e]" : "text-[#8a7141]"}`} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Right: Meta Badge + Import/Share */}
          <div className="flex items-center gap-2.5">
            <Link
              href="/meta"
              title="View active Meta Standards & Weekly Patch History"
              className="hidden items-center gap-2 border border-[#46b3a8]/40 bg-[#111a18] px-2.5 py-1 text-xs text-[#9ea89e] transition-colors hover:border-[#46b3a8] hover:text-[#e6dec8] md:flex"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#46b3a8]" />
              <span className="font-mono-dw text-[#46b3a8]">{metaVersion}</span>
              <span className="text-[#8a7141]">|</span>
              <span>Patched {formattedDate}</span>
            </Link>

            <button
              type="button"
              id="nav-import-build-btn"
              onClick={() => setImportOpen(true)}
              className="dw-btn-secondary flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
            >
              <Share2 className="h-3.5 w-3.5 text-[#c8ab6e]" />
              <span>Import Build</span>
            </button>
          </div>
        </div>
      </header>

      {/* Import Build Modal */}
      {importOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Import Deepwoken Build"
        >
          <div className="dw-panel w-full max-w-lg p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-serif-dw text-lg font-semibold text-[#c8ab6e]">
                Import Build Share Link or JSON
              </h2>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="p-1 text-[#9ea89e] hover:text-[#e6dec8]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs text-[#9ea89e]">
              Paste a Deepwoken Forge share URL (<code className="font-mono-dw text-[#46b3a8]">?build=...</code>), raw share token, or exported build JSON to load it directly into the Custom Designer.
            </p>
            <textarea
              id="import-build-textarea"
              value={importInput}
              onChange={(e) => setImportInput(e.target.value)}
              rows={5}
              placeholder="https://.../builder?build=eyJ0Ijoi... or { &quot;weaponId&quot;: ... }"
              className="dw-input font-mono-dw mt-3 w-full p-3 text-xs"
            />
            {importError && (
              <div className="mt-2 border border-[#b84a4a]/60 bg-[#b84a4a]/15 px-3 py-2 text-xs text-[#e8a4a4]">
                {importError}
              </div>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="dw-btn-secondary px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                id="import-build-confirm-btn"
                onClick={handleImportSubmit}
                className="dw-btn-primary px-4 py-2 text-xs"
              >
                Load in Custom Builder
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
