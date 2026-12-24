/**
 * Optional public r/deepwoken 30-day build collector.
 * Queries Reddit's public JSON search endpoint for past-month deepwoken.co/builder?id=... links,
 * validates via api.deepwoken.co + solver.ts, and tags source: "reddit" with lower trust weight (0.7).
 */
import "dotenv/config";
import { extractDeepwokenBuildIds } from "@deepwoken/shared";
import { ingestCandidateBuilds } from "../apps/web/src/lib/meta/store";

const REDDIT_SEARCH_URL =
  "https://www.reddit.com/r/deepwoken/search.json?q=deepwoken.co%2Fbuilder&restrict_sr=1&sort=new&t=month&limit=35";

async function main() {
  console.log("=== Deepwoken r/deepwoken 30-Day Build Collector ===");
  try {
    const res = await fetch(REDDIT_SEARCH_URL, {
      headers: { "User-Agent": "DeepwokenForgeMetaCollector/1.0" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      console.log(`[scrape-reddit] Reddit returned HTTP ${res.status}. Skipping gracefully.`);
      return;
    }

    const data = (await res.json()) as {
      data?: {
        children?: Array<{
          data?: {
            id?: string;
            title?: string;
            selftext?: string;
            url?: string;
            author?: string;
            permalink?: string;
            created_utc?: number;
          };
        }>;
      };
    };

    const posts = data.data?.children ?? [];
    const queue: Parameters<typeof ingestCandidateBuilds>[0] = [];
    const cutoffMs = Date.now() - 30 * 24 * 60 * 60 * 1000;

    for (const child of posts) {
      const p = child.data;
      if (!p) continue;
      const pubMs = (p.created_utc ?? 0) * 1000;
      if (pubMs && pubMs < cutoffMs) continue;

      const combined = `${p.title ?? ""}\n${p.url ?? ""}\n${p.selftext ?? ""}`;
      const links = extractDeepwokenBuildIds(combined, `r/deepwoken (u/${p.author ?? "unknown"})`);
      for (const link of links) {
        queue.push({
          buildId: link.buildId,
          source: "reddit",
          creatorOrServer: `r/deepwoken (u/${p.author ?? "unknown"})`,
          sourceUrl: p.permalink ? `https://www.reddit.com${p.permalink}` : undefined,
          publishedAt: pubMs ? new Date(pubMs).toISOString() : new Date().toISOString(),
          trustWeight: 0.7,
          category: link.category,
          tags: link.tags,
          notes: p.title ?? link.contextSnippet,
        });
      }
    }

    console.log(`[scrape-reddit] Found ${queue.length} candidate build links from ${posts.length} recent posts.`);
    if (queue.length === 0) return;

    const result = await ingestCandidateBuilds(queue);
    console.log(
      `[scrape-reddit] Complete: ${result.added} added, ${result.duplicates} duplicates, ${result.rejected} rejected.`
    );
  } catch (err) {
    console.log(
      `[scrape-reddit] Reddit unreachable from current host (${err instanceof Error ? err.message : "network error"}).`
    );
  }
}

void main();
