import fs from "node:fs";
import path from "node:path";
import { SEED_WIKI_CHUNKS, WikiChunk, WikiCitation } from "@deepwoken/shared";

function resolveWikiIndexPath(): string {
  if (process.env.K_SERVICE) {
    const tmpDir = "/tmp/deepwoken-data";
    fs.mkdirSync(tmpDir, { recursive: true });
    return path.join(tmpDir, "runtime-wiki-index.json");
  }
  const candidates = [
    path.resolve(process.cwd(), "src/data"),
    path.resolve(process.cwd(), "apps/web/src/data"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.dirname(dir))) {
      fs.mkdirSync(dir, { recursive: true });
      return path.join(dir, "runtime-wiki-index.json");
    }
  }
  const fallback = path.resolve(process.cwd(), "data");
  fs.mkdirSync(fallback, { recursive: true });
  return path.join(fallback, "runtime-wiki-index.json");
}

const WIKI_INDEX_FILE = resolveWikiIndexPath();
const MEDIAWIKI_API = "https://deepwoken.fandom.com/api.php";

let wikiCache: WikiChunk[] | null = null;

export function getWikiIndex(): WikiChunk[] {
  if (wikiCache) return wikiCache;
  if (fs.existsSync(WIKI_INDEX_FILE)) {
    try {
      wikiCache = JSON.parse(fs.readFileSync(WIKI_INDEX_FILE, "utf8")) as WikiChunk[];
      return wikiCache;
    } catch {
      // fallback to seed
    }
  }
  wikiCache = [...SEED_WIKI_CHUNKS];
  fs.writeFileSync(WIKI_INDEX_FILE, JSON.stringify(wikiCache, null, 2), "utf8");
  return wikiCache;
}

export function saveWikiIndex(chunks: WikiChunk[]): void {
  fs.writeFileSync(WIKI_INDEX_FILE, JSON.stringify(chunks, null, 2), "utf8");
  wikiCache = chunks;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9'\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1);
}

/**
 * Lightweight deterministic bag-of-trigrams + token vector cosine similarity
 * paired with BM25-style keyword boosting for zero-dependency hybrid RAG.
 */
function buildTermVector(text: string): Map<string, number> {
  const vec = new Map<string, number>();
  const tokens = tokenize(text);
  for (const tok of tokens) {
    vec.set(tok, (vec.get(tok) ?? 0) + 1);
    if (tok.length >= 4) {
      for (let i = 0; i <= tok.length - 4; i++) {
        const gram = `#${tok.slice(i, i + 4)}`;
        vec.set(gram, (vec.get(gram) ?? 0) + 0.35);
      }
    }
  }
  return vec;
}

function cosineSimilarity(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const v of a.values()) normA += v * v;
  for (const v of b.values()) normB += v * v;
  if (normA === 0 || normB === 0) return 0;
  for (const [k, va] of a.entries()) {
    const vb = b.get(k);
    if (vb) dot += va * vb;
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function scoreChunkHybrid(query: string, chunk: WikiChunk): number {
  const qLower = query.toLowerCase();
  const qTokens = tokenize(query);
  const titleLower = chunk.pageTitle.toLowerCase();
  const sectionLower = chunk.section.toLowerCase();
  const contentLower = chunk.content.toLowerCase();

  let keywordScore = 0;
  if (titleLower.includes(qLower)) keywordScore += 3.0;
  for (const tok of qTokens) {
    if (titleLower.includes(tok)) keywordScore += 1.4;
    if (sectionLower.includes(tok)) keywordScore += 0.9;
    if (chunk.keywords.some((kw) => kw.toLowerCase().includes(tok))) keywordScore += 1.1;
    if (contentLower.includes(tok)) keywordScore += 0.45;
  }

  const qVec = buildTermVector(query);
  const docVec = buildTermVector(`${chunk.pageTitle} ${chunk.section} ${chunk.keywords.join(" ")} ${chunk.content}`);
  const vectorScore = cosineSimilarity(qVec, docVec) * 4.0;

  return keywordScore + vectorScore;
}

export function stripWikiMarkup(raw: string): string {
  return raw
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\{\{[\s\S]*?\}\}/g, " ")
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, "$1")
    .replace(/'{2,}/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Live MediaWiki API search fallback against https://deepwoken.fandom.com/api.php
 * Automatically caches fetched snippets into the local Wiki index.
 */
async function fetchLiveMediaWikiFallback(query: string): Promise<WikiChunk[]> {
  try {
    const searchUrl = `${MEDIAWIKI_API}?action=query&list=search&srsearch=${encodeURIComponent(
      query
    )}&srlimit=3&format=json&origin=*`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(searchUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];

    const data = (await res.json()) as {
      query?: { search?: Array<{ title: string; snippet: string; pageid: number }> };
    };
    const results = data.query?.search ?? [];
    if (results.length === 0) return [];

    const now = new Date().toISOString();
    const liveChunks: WikiChunk[] = results.map((r) => ({
      id: `wiki-live-${r.pageid}`,
      pageTitle: r.title,
      section: "Wiki Summary (Live MediaWiki)",
      category: "Live Lookup",
      url: `https://deepwoken.fandom.com/wiki/${encodeURIComponent(r.title.replace(/ /g, "_"))}`,
      content: stripWikiMarkup(r.snippet),
      keywords: tokenize(r.title),
      updatedAt: now,
    }));

    // Merge into local cache
    const existing = getWikiIndex();
    const existingIds = new Set(existing.map((c) => c.id));
    const newlyAdded = liveChunks.filter((c) => !existingIds.has(c.id));
    if (newlyAdded.length > 0) {
      saveWikiIndex([...existing, ...newlyAdded]);
    }
    return liveChunks;
  } catch {
    return [];
  }
}

export async function searchWiki(
  query: string,
  options?: { limit?: number; allowLiveFallback?: boolean }
): Promise<Array<WikiChunk & { score: number }>> {
  const limit = options?.limit ?? 4;
  const allowLiveFallback = options?.allowLiveFallback ?? true;

  const chunks = getWikiIndex();
  const scored = chunks
    .map((chunk) => ({ ...chunk, score: scoreChunkHybrid(query, chunk) }))
    .filter((c) => c.score > 0.4)
    .sort((a, b) => b.score - a.score);

  if (scored.length >= 2 || !allowLiveFallback) {
    return scored.slice(0, limit);
  }

  const live = await fetchLiveMediaWikiFallback(query);
  if (live.length === 0) return scored.slice(0, limit);

  const combined = [
    ...scored,
    ...live.map((c) => ({ ...c, score: Math.max(1.2, scoreChunkHybrid(query, c)) })),
  ];
  const dedup = new Map<string, WikiChunk & { score: number }>();
  for (const item of combined) {
    if (!dedup.has(item.id)) dedup.set(item.id, item);
  }
  return Array.from(dedup.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export function chunksToCitations(
  chunks: Array<WikiChunk & { score?: number }>,
  reasonPrefix = "Supports build mechanics"
): WikiCitation[] {
  return chunks.map((c) => ({
    pageTitle: c.pageTitle,
    section: c.section,
    url: c.url,
    snippet: c.content.length > 220 ? `${c.content.slice(0, 217)}...` : c.content,
    relevanceReason: `${reasonPrefix}: ${c.pageTitle} — ${c.section}`,
  }));
}
