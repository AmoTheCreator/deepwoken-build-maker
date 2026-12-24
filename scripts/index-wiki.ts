/**
 * CLI script to ingest Deepwoken Fandom MediaWiki API pages, strip wikitext/HTML,
 * split cleanly by section headings, and save to apps/web/src/data/runtime-wiki-index.json.
 */
import fs from "node:fs";
import path from "node:path";
import { SEED_WIKI_CHUNKS, WikiChunk } from "@deepwoken/shared";

const MEDIAWIKI_API = "https://deepwoken.fandom.com/api.php";
const OUTPUT_FILE = path.resolve(process.cwd(), "apps/web/src/data/runtime-wiki-index.json");

const DEFAULT_TITLES = [
  "Shrine of Order",
  "Shrine of Mastery",
  "Shadowcast",
  "Frostdraw",
  "Flamecharm",
  "Galebreathe",
  "Thundercall",
  "Ironsing",
  "Silentheart",
  "Dawnwalker",
  "Jetstriker",
  "Starkindred",
  "Reinforced Armor",
];

function stripWikitext(raw: string): string {
  return raw
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\{\{[\s\S]*?\}\}/g, " ")
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, "$1")
    .replace(/'{2,}/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function splitBySection(title: string, wikitext: string): WikiChunk[] {
  const sections = wikitext.split(/\n==+\s*([^=\n]+?)\s*==+\n/);
  const url = `https://deepwoken.fandom.com/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
  const now = new Date().toISOString();
  const chunks: WikiChunk[] = [];

  const intro = stripWikitext(sections[0] || "");
  if (intro.length > 60) {
    chunks.push({
      id: `wiki-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-overview`,
      pageTitle: title,
      section: "Overview",
      category: "Wiki",
      url,
      content: intro.slice(0, 1200),
      keywords: title.toLowerCase().split(/\s+/),
      updatedAt: now,
    });
  }

  for (let i = 1; i < sections.length; i += 2) {
    const heading = (sections[i] || "Details").trim();
    const body = stripWikitext(sections[i + 1] || "");
    if (body.length < 50) continue;
    chunks.push({
      id: `wiki-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${i}`,
      pageTitle: title,
      section: heading,
      category: "Wiki",
      url: `${url}#${encodeURIComponent(heading.replace(/ /g, "_"))}`,
      content: body.slice(0, 1200),
      keywords: [...title.toLowerCase().split(/\s+/), ...heading.toLowerCase().split(/\s+/)],
      updatedAt: now,
    });
  }

  return chunks;
}

async function fetchPageWikitext(title: string): Promise<string | null> {
  try {
    const url = `${MEDIAWIKI_API}?action=query&prop=revisions&rvprop=content&rvslots=main&titles=${encodeURIComponent(
      title
    )}&format=json&formatversion=2&origin=*`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      query?: { pages?: Array<{ revisions?: Array<{ slots?: { main?: { content?: string } } }> }> };
    };
    return data.query?.pages?.[0]?.revisions?.[0]?.slots?.main?.content ?? null;
  } catch {
    return null;
  }
}

async function main() {
  const customTitles = process.argv.slice(2);
  const titles = customTitles.length > 0 ? customTitles : DEFAULT_TITLES;
  const collected: WikiChunk[] = [...SEED_WIKI_CHUNKS];
  const seenIds = new Set(collected.map((c) => c.id));
  let fetchedPages = 0;

  for (const title of titles) {
    const raw = await fetchPageWikitext(title);
    if (!raw) continue;
    fetchedPages++;
    for (const chunk of splitBySection(title, raw)) {
      if (!seenIds.has(chunk.id)) {
        collected.push(chunk);
        seenIds.add(chunk.id);
      }
    }
  }

  fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(collected, null, 2), "utf8");
  console.log(
    `[index-wiki] Indexed ${collected.length} chunks (${fetchedPages}/${titles.length} live MediaWiki pages fetched) -> ${OUTPUT_FILE}`
  );
}

void main();
