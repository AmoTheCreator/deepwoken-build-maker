"use client";

import { useMemo, useState } from "react";
import { BookOpen, ExternalLink, Search, Shield, Sparkles, Swords } from "lucide-react";
import { GameDatabase, WikiChunk } from "@deepwoken/shared";

interface CodexClientProps {
  db: GameDatabase;
  initialWikiChunks: WikiChunk[];
}

type CodexTab = "talents" | "weapons" | "oaths" | "mantras" | "wiki";

export function CodexClient({ db, initialWikiChunks }: CodexClientProps) {
  const [tab, setTab] = useState<CodexTab>("talents");
  const [query, setQuery] = useState("");
  const [wikiQuery, setWikiQuery] = useState("");
  const [wikiResults, setWikiResults] = useState<WikiChunk[]>(initialWikiChunks);
  const [searchingWiki, setSearchingWiki] = useState(false);

  const q = query.toLowerCase().trim();

  const filteredTalents = useMemo(
    () =>
      db.talents.filter(
        (t) =>
          !q ||
          `${t.name} ${t.category} ${t.rarity} ${t.description} ${t.tags.join(" ")}`.toLowerCase().includes(q)
      ),
    [db.talents, q]
  );

  const filteredWeapons = useMemo(
    () =>
      db.weapons.filter(
        (w) =>
          !q ||
          `${w.name} ${w.weaponClass} ${w.description} ${w.tags.join(" ")}`.toLowerCase().includes(q)
      ),
    [db.weapons, q]
  );

  const filteredOaths = useMemo(
    () =>
      db.oaths.filter(
        (o) => !q || `${o.name} ${o.description}`.toLowerCase().includes(q)
      ),
    [db.oaths, q]
  );

  const filteredMantras = useMemo(
    () =>
      db.mantras.filter(
        (m) => !q || `${m.name} ${m.type} ${m.attunement ?? ""} ${m.description}`.toLowerCase().includes(q)
      ),
    [db.mantras, q]
  );

  async function handleWikiSearch(e?: React.FormEvent) {
    e?.preventDefault();
    if (!wikiQuery.trim()) {
      setWikiResults(initialWikiChunks);
      return;
    }
    setSearchingWiki(true);
    try {
      const res = await fetch(`/api/wiki/search?q=${encodeURIComponent(wikiQuery.trim())}&limit=8`);
      const data = (await res.json()) as { results?: WikiChunk[] };
      setWikiResults(data.results ?? []);
    } finally {
      setSearchingWiki(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="dw-panel p-5 sm:p-6">
        <h1 className="font-serif-dw text-2xl font-bold tracking-wider text-[#e6dec8] sm:text-3xl">
          DEEPWOKEN WIKI &amp; TALENT CODEX
        </h1>
        <p className="mt-1.5 text-sm text-[#9ea89e]">
          Inspect Layer A structured stat requirements, mutual exclusives, and pre-shrine scaling tags—or query Layer B hybrid Deepwoken Wiki RAG directly.
        </p>

        {/* Tab Bar */}
        <div className="mt-5 flex flex-wrap gap-2">
          {[
            { id: "talents", label: `Talents (${db.talents.length})`, icon: Sparkles },
            { id: "weapons", label: `Weapons (${db.weapons.length})`, icon: Swords },
            { id: "oaths", label: `Oaths (${db.oaths.length})`, icon: Shield },
            { id: "mantras", label: `Mantras (${db.mantras.length})`, icon: Sparkles },
            { id: "wiki", label: "Deepwoken Wiki RAG", icon: BookOpen },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                id={`codex-tab-${item.id}`}
                onClick={() => setTab(item.id as CodexTab)}
                className={`flex items-center gap-1.5 border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-[#c8ab6e] bg-[#172320] text-[#e6dec8]"
                    : "border-[#8a7141]/35 bg-[#0a100f]/70 text-[#9ea89e] hover:border-[#c8ab6e]/70"
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? "text-[#c8ab6e]" : "text-[#8a7141]"}`} />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Search Bar */}
        {tab !== "wiki" ? (
          <div className="relative mt-4">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#8a7141]" />
            <input
              id="codex-search-input"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Filter ${tab} by name, stat, tag, or mechanics...`}
              className="dw-input w-full py-2 pl-9 pr-3 text-xs"
            />
          </div>
        ) : (
          <form onSubmit={handleWikiSearch} className="mt-4 flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#46b3a8]" />
              <input
                id="wiki-rag-search-input"
                type="text"
                value={wikiQuery}
                onChange={(e) => setWikiQuery(e.target.value)}
                placeholder="Query Deepwoken Wiki mechanics (e.g. Shrine of Order, Reinforced Armor, Diluvian Frostdraw)..."
                className="dw-input w-full py-2 pl-9 pr-3 text-xs"
              />
            </div>
            <button type="submit" id="wiki-rag-search-btn" className="dw-btn-primary px-5 py-2 text-xs">
              {searchingWiki ? "Searching..." : "Search Wiki"}
            </button>
          </form>
        )}
      </section>

      {/* Content Grid */}
      {tab === "talents" && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {filteredTalents.map((t) => (
            <div key={t.id} className="dw-panel p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-serif-dw text-sm font-bold text-[#e6dec8]">{t.name}</h3>
                  <div className="text-[11px] text-[#c8ab6e]">
                    {t.category} • {t.rarity}
                  </div>
                </div>
                <a
                  href={t.wikiUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#46b3a8] hover:text-[#e6dec8]"
                  aria-label={`Open ${t.name} on Wiki`}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#9ea89e]">{t.description}</p>
              <div className="font-mono-dw mt-3 flex flex-wrap items-center gap-1.5 text-[10px]">
                <span className="border border-[#8a7141]/40 bg-[#0a100f] px-2 py-0.5 text-[#c8ab6e]">
                  Req: {Object.entries(t.statReqs).map(([k, v]) => `${v} ${k}`).join(", ") || "None"}
                </span>
                {t.nerfedOnStatDrop && (
                  <span className="border border-[#b84a4a]/60 bg-[#b84a4a]/15 px-2 py-0.5 text-[#f0b4b4]">
                    Nerfed on Post-Shrine Drop
                  </span>
                )}
                {t.mutuallyExclusiveWith && t.mutuallyExclusiveWith.length > 0 && (
                  <span className="border border-[#c8ab6e]/50 bg-[#c8ab6e]/10 px-2 py-0.5 text-[#e6dec8]">
                    Excl: {t.mutuallyExclusiveWith.join(", ")}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "weapons" && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {filteredWeapons.map((w) => (
            <div key={w.id} className="dw-panel p-4">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-serif-dw text-sm font-bold text-[#e6dec8]">{w.name}</h3>
                  <div className="text-[11px] text-[#c8ab6e]">{w.weaponClass} Weapon</div>
                </div>
                <a href={w.wikiUrl} target="_blank" rel="noreferrer" className="text-[#46b3a8]">
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              <p className="mt-2 text-xs text-[#9ea89e]">{w.description}</p>
              <div className="font-mono-dw mt-3 grid grid-cols-3 gap-1.5 text-[10px]">
                <div className="dw-subpanel p-1.5">
                  <div className="text-[#9ea89e]">DMG</div>
                  <div className="text-[#e6dec8]">{w.baseDamage}</div>
                </div>
                <div className="dw-subpanel p-1.5">
                  <div className="text-[#9ea89e]">POSTURE</div>
                  <div className="text-[#e6dec8]">{w.postureDamage}</div>
                </div>
                <div className="dw-subpanel p-1.5">
                  <div className="text-[#9ea89e]">PEN</div>
                  <div className="text-[#46b3a8]">{Math.round(w.penetration * 100)}%</div>
                </div>
              </div>
              <div className="font-mono-dw mt-2 text-[11px] text-[#c8ab6e]">
                Reqs: {Object.entries(w.statReqs).map(([k, v]) => `${v} ${k}`).join(", ")}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "oaths" && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filteredOaths.map((o) => (
            <div key={o.id} className="dw-panel p-4">
              <div className="flex items-start justify-between">
                <h3 className="font-serif-dw text-base font-bold text-[#c8ab6e]">{o.name}</h3>
                <a href={o.wikiUrl} target="_blank" rel="noreferrer" className="text-[#46b3a8]">
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#e6dec8]">{o.description}</p>
              <div className="font-mono-dw mt-3 flex flex-wrap gap-2 text-[11px]">
                <span className="border border-[#8a7141]/40 bg-[#0a100f] px-2 py-0.5 text-[#c8ab6e]">
                  Stats: {Object.entries(o.statReqs).map(([k, v]) => `${v} ${k}`).join(", ") || "None"}
                </span>
                {o.forbiddenAttunements && (
                  <span className="border border-[#b84a4a] bg-[#b84a4a]/15 px-2 py-0.5 text-[#f0b4b4]">
                    Attunementless Only
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "mantras" && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {filteredMantras.map((m) => (
            <div key={m.id} className="dw-panel p-4">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-serif-dw text-sm font-bold text-[#e6dec8]">{m.name}</h3>
                  <div className="font-mono-dw text-[11px] text-[#46b3a8]">
                    {"★".repeat(m.stars)} {m.type} • {m.attunement ?? "Universal"}
                  </div>
                </div>
                <a href={m.wikiUrl} target="_blank" rel="noreferrer" className="text-[#46b3a8]">
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              <p className="mt-2 text-xs text-[#9ea89e]">{m.description}</p>
              <div className="font-mono-dw mt-2 text-[11px] text-[#c8ab6e]">
                Reqs: {Object.entries(m.statReqs).map(([k, v]) => `${v} ${k}`).join(", ") || "Oath"}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "wiki" && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {wikiResults.map((chunk) => (
            <article key={chunk.id} className="dw-panel p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-[#46b3a8]">{chunk.category}</span>
                  <h3 className="font-serif-dw text-base font-bold text-[#e6dec8]">
                    {chunk.pageTitle} — {chunk.section}
                  </h3>
                </div>
                <a
                  href={chunk.url}
                  target="_blank"
                  rel="noreferrer"
                  className="dw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] text-[#46b3a8]"
                >
                  <span>Wiki</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#9ea89e]">{chunk.content}</p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
