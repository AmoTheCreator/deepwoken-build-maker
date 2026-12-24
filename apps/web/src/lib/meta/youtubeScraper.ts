import {
  BuildFocus,
  MetaSourcesConfig,
  extractDeepwokenBuildIds,
  inferContextFromText,
} from "@deepwoken/shared";
import { getMetaSourcesConfig, ingestCandidateBuilds } from "./store";

export interface YoutubeVideoCandidate {
  videoId: string;
  title: string;
  channelTitle: string;
  channelHandle?: string;
  publishedAt: string;
  description: string;
  topComments: string[];
  viewCount: number;
  likeCount: number;
  tags?: string[];
}

export interface YoutubeFilterEvaluation {
  accepted: boolean;
  reason?: string;
  isPriorityCreator: boolean;
  trustWeight: number;
  extractedBuildIds: string[];
  category: BuildFocus;
  tags: string[];
}

export function isWithinWindowDays(publishedAt: string, windowDays = 30, nowMs = Date.now()): boolean {
  const ts = new Date(publishedAt).getTime();
  if (!Number.isFinite(ts)) return false;
  const cutoff = nowMs - windowDays * 24 * 60 * 60 * 1000;
  return ts >= cutoff && ts <= nowMs + 24 * 60 * 60 * 1000;
}

export function isClickbaitOrTrollTitle(
  title: string,
  tags: string[] = [],
  excludeKeywords: string[] = []
): string | null {
  const haystack = `${title} ${tags.join(" ")}`.toLowerCase();
  for (const kw of excludeKeywords) {
    if (haystack.includes(kw.toLowerCase())) {
      return kw;
    }
  }
  return null;
}

export function findPriorityChannel(
  channelTitle: string,
  channelHandle: string | undefined,
  cfg: MetaSourcesConfig
): MetaSourcesConfig["priorityChannels"][number] | null {
  const titleLower = channelTitle.toLowerCase();
  const handleLower = (channelHandle ?? "").toLowerCase();
  for (const ch of cfg.priorityChannels) {
    const h = ch.handle.toLowerCase().replace(/^@/, "");
    const n = ch.name.toLowerCase();
    if (
      titleLower.includes(n) ||
      titleLower.includes(h) ||
      (handleLower && (handleLower.includes(h) || handleLower.includes(n)))
    ) {
      return ch;
    }
  }
  return null;
}

/**
 * Pure quality filter & link extractor for a YouTube video candidate.
 * Enforces 30-day recency, anti-clickbait/troll keyword rejection,
 * engagement floors for non-priority channels, and deepwoken.co link presence in description OR pinned/top comments.
 */
export function evaluateYoutubeCandidate(
  video: YoutubeVideoCandidate,
  cfg: MetaSourcesConfig,
  nowMs = Date.now()
): YoutubeFilterEvaluation {
  const priority = findPriorityChannel(video.channelTitle, video.channelHandle, cfg);
  const isPriorityCreator = Boolean(priority);
  const trustWeight = priority?.trustWeight ?? 1.25;

  if (!isWithinWindowDays(video.publishedAt, cfg.windowDays, nowMs)) {
    return {
      accepted: false,
      reason: `Video published outside ${cfg.windowDays}-day window (${video.publishedAt}).`,
      isPriorityCreator,
      trustWeight,
      extractedBuildIds: [],
      category: priority?.focus ?? "PvP",
      tags: [],
    };
  }

  const blockedKw = isClickbaitOrTrollTitle(video.title, video.tags ?? [], cfg.excludeKeywords);
  if (blockedKw) {
    return {
      accepted: false,
      reason: `Rejected clickbait/troll keyword "${blockedKw}" in title/tags.`,
      isPriorityCreator,
      trustWeight,
      extractedBuildIds: [],
      category: priority?.focus ?? "PvP",
      tags: [],
    };
  }

  if (!isPriorityCreator) {
    const likeRatio = video.viewCount > 0 ? video.likeCount / video.viewCount : 0;
    const passesViews = video.viewCount >= cfg.engagement.minViews;
    const passesLikes = likeRatio >= cfg.engagement.minLikeRatio;
    if (!passesViews && !passesLikes) {
      return {
        accepted: false,
        reason: `Below engagement floor (views=${video.viewCount} < ${cfg.engagement.minViews}, likeRatio=${likeRatio.toFixed(3)} < ${cfg.engagement.minLikeRatio}).`,
        isPriorityCreator,
        trustWeight,
        extractedBuildIds: [],
        category: "PvP",
        tags: [],
      };
    }
  }

  // Extract deepwoken.co/builder?id=... links from BOTH description AND pinned/top comments
  const combinedText = [video.title, video.description, ...video.topComments].join("\n");
  const links = extractDeepwokenBuildIds(combinedText, video.channelHandle || video.channelTitle);
  if (links.length === 0) {
    return {
      accepted: false,
      reason: "No parseable deepwoken.co/builder?id=... link found in description or top comments.",
      isPriorityCreator,
      trustWeight,
      extractedBuildIds: [],
      category: priority?.focus ?? "PvP",
      tags: [],
    };
  }

  const inferred = inferContextFromText(`${video.title} ${video.description}`);
  const category: BuildFocus =
    inferred.tags.includes("PvE") || inferred.tags.includes("Diluvian") || inferred.tags.includes("Layer 2")
      ? inferred.category
      : priority?.focus ?? inferred.category;

  return {
    accepted: true,
    isPriorityCreator,
    trustWeight,
    extractedBuildIds: links.map((l) => l.buildId),
    category,
    tags: inferred.tags,
  };
}

/**
 * Primary method: YouTube Data API v3 search + video details + pinned/top comment threads (strictly past 30 days).
 */
async function fetchViaYoutubeDataApi(
  query: string,
  apiKey: string,
  publishedAfterIso: string,
  maxResults = 6
): Promise<YoutubeVideoCandidate[]> {
  try {
    const searchUrl =
      `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&order=relevance` +
      `&maxResults=${maxResults}&publishedAfter=${encodeURIComponent(publishedAfterIso)}` +
      `&q=${encodeURIComponent(query)}&key=${encodeURIComponent(apiKey)}`;

    const searchRes = await fetch(searchUrl, { signal: AbortSignal.timeout(6000) });
    if (!searchRes.ok) return [];
    const searchData = (await searchRes.json()) as {
      items?: Array<{ id?: { videoId?: string } }>;
    };
    const videoIds = (searchData.items ?? [])
      .map((i) => i.id?.videoId)
      .filter((id): id is string => Boolean(id));
    if (videoIds.length === 0) return [];

    const detailsUrl =
      `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${encodeURIComponent(
        videoIds.join(",")
      )}&key=${encodeURIComponent(apiKey)}`;
    const detailsRes = await fetch(detailsUrl, { signal: AbortSignal.timeout(6000) });
    if (!detailsRes.ok) return [];
    const detailsData = (await detailsRes.json()) as {
      items?: Array<{
        id: string;
        snippet?: { title?: string; channelTitle?: string; publishedAt?: string; description?: string; tags?: string[] };
        statistics?: { viewCount?: string; likeCount?: string };
      }>;
    };

    const candidates: YoutubeVideoCandidate[] = [];
    for (const item of detailsData.items ?? []) {
      const topComments: string[] = [];
      try {
        const commentsUrl =
          `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&order=relevance&maxResults=5` +
          `&videoId=${encodeURIComponent(item.id)}&key=${encodeURIComponent(apiKey)}`;
        const cRes = await fetch(commentsUrl, { signal: AbortSignal.timeout(4000) });
        if (cRes.ok) {
          const cData = (await cRes.json()) as {
            items?: Array<{ snippet?: { topLevelComment?: { snippet?: { textOriginal?: string } } } }>;
          };
          for (const c of cData.items ?? []) {
            const txt = c.snippet?.topLevelComment?.snippet?.textOriginal;
            if (txt) topComments.push(txt);
          }
        }
      } catch {
        // Comments disabled or unavailable
      }

      candidates.push({
        videoId: item.id,
        title: item.snippet?.title ?? "",
        channelTitle: item.snippet?.channelTitle ?? "",
        publishedAt: item.snippet?.publishedAt ?? new Date().toISOString(),
        description: item.snippet?.description ?? "",
        topComments,
        viewCount: Number(item.statistics?.viewCount ?? 0),
        likeCount: Number(item.statistics?.likeCount ?? 0),
        tags: item.snippet?.tags ?? [],
      });
    }

    return candidates;
  } catch {
    return [];
  }
}

/**
 * Zero-API-key fallback: InnerTube search endpoint (`youtubei/v1/search`) with month filter (`sp=EgIIBA%3D%3D`)
 * + watch-page description scrape for deepwoken.co/builder links.
 */
async function fetchViaInnerTubeFallback(query: string): Promise<YoutubeVideoCandidate[]> {
  try {
    const res = await fetch("https://www.youtube.com/youtubei/v1/search?prettyPrint=false", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
      },
      body: JSON.stringify({
        context: {
          client: { clientName: "WEB", clientVersion: "2.20250101.00.00" },
        },
        query,
        params: "EgIIBA%3D%3D", // Past month filter
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const text = await res.text();
    const idMatches = Array.from(text.matchAll(/"videoId":"([A-Za-z0-9_-]{11})"/g))
      .map((m) => m[1])
      .filter((v, idx, arr) => arr.indexOf(v) === idx)
      .slice(0, 5);

    const out: YoutubeVideoCandidate[] = [];
    for (const vid of idMatches) {
      try {
        const watchRes = await fetch(`https://www.youtube.com/watch?v=${vid}`, {
          signal: AbortSignal.timeout(5000),
          headers: { "User-Agent": "Mozilla/5.0" },
        });
        if (!watchRes.ok) continue;
        const html = await watchRes.text();
        const title = html.match(/"title":"([^"]{3,160})"/)?.[1] ?? query;
        const author = html.match(/"author":"([^"]{2,80})"/)?.[1] ?? "YouTube Creator";
        const desc = html.match(/"shortDescription":"((?:[^"\\]|\\.)*)"/)?.[1]?.replace(/\\n/g, "\n") ?? "";
        const views = Number(html.match(/"viewCount":"(\d+)"/)?.[1] ?? 0);
        const pubDate = html.match(/"publishDate":"([^"]+)"/)?.[1] ?? new Date().toISOString();

        out.push({
          videoId: vid,
          title,
          channelTitle: author,
          publishedAt: pubDate,
          description: desc,
          topComments: [],
          viewCount: views,
          likeCount: Math.round(views * 0.03),
        });
      } catch {
        // skip individual watch failure
      }
    }
    return out;
  } catch {
    return [];
  }
}

export interface YoutubeScrapeSummary {
  mode: "youtube_data_api_v3" | "innertube_fallback";
  queriesScanned: number;
  videosInspected: number;
  videosRejectedByFilter: number;
  buildLinksFound: number;
  added: number;
  duplicates: number;
  rejectedBySolver: number;
  notes: string;
}

/**
 * Runs a full 30-day YouTube meta-build scrape using config/meta-sources.json,
 * extracts deepwoken.co/builder?id=... links, validates via solver.ts, and updates verified_builds.json + meta_intelligence.json.
 */
export async function runYoutube30DayScrape(options?: {
  maxQueries?: number;
}): Promise<YoutubeScrapeSummary> {
  const cfg = getMetaSourcesConfig();
  const apiKey = process.env.YOUTUBE_API_KEY?.trim() || "";
  const mode = apiKey ? "youtube_data_api_v3" : "innertube_fallback";
  const publishedAfter = new Date(Date.now() - cfg.windowDays * 24 * 60 * 60 * 1000).toISOString();

  const queries = cfg.searchQueries.slice(0, options?.maxQueries ?? 6);
  const seenVideos = new Set<string>();
  const candidates: YoutubeVideoCandidate[] = [];

  for (const q of queries) {
    const batch = apiKey
      ? await fetchViaYoutubeDataApi(q, apiKey, publishedAfter, 5)
      : await fetchViaInnerTubeFallback(q);
    for (const v of batch) {
      if (!seenVideos.has(v.videoId)) {
        seenVideos.add(v.videoId);
        candidates.push(v);
      }
    }
  }

  let videosRejectedByFilter = 0;
  const ingestQueue: Parameters<typeof ingestCandidateBuilds>[0] = [];

  for (const vid of candidates) {
    const evalRes = evaluateYoutubeCandidate(vid, cfg);
    if (!evalRes.accepted) {
      videosRejectedByFilter++;
      continue;
    }
    for (const buildId of evalRes.extractedBuildIds) {
      ingestQueue.push({
        buildId,
        source: "youtube",
        creatorOrServer: vid.channelHandle || vid.channelTitle,
        sourceUrl: `https://www.youtube.com/watch?v=${vid.videoId}`,
        publishedAt: vid.publishedAt,
        trustWeight: evalRes.trustWeight,
        category: evalRes.category,
        tags: evalRes.tags,
        notes: `Scraped from YouTube video "${vid.title}" (${vid.channelTitle}).`,
      });
    }
  }

  if (ingestQueue.length === 0) {
    return {
      mode,
      queriesScanned: queries.length,
      videosInspected: candidates.length,
      videosRejectedByFilter,
      buildLinksFound: 0,
      added: 0,
      duplicates: 0,
      rejectedBySolver: 0,
      notes:
        candidates.length === 0
          ? "YouTube endpoints unreachable from current host or returned 0 recent videos; local 30-day verified seed & ingested builds remain active."
          : "No new valid deepwoken.co build links passed quality filters in this sweep.",
    };
  }

  const ingestRes = await ingestCandidateBuilds(ingestQueue);
  return {
    mode,
    queriesScanned: queries.length,
    videosInspected: candidates.length,
    videosRejectedByFilter,
    buildLinksFound: ingestQueue.length,
    added: ingestRes.added,
    duplicates: ingestRes.duplicates,
    rejectedBySolver: ingestRes.rejected,
    notes: `Completed 30-day YouTube scrape via ${mode}: ${ingestRes.added} added, ${ingestRes.duplicates} duplicates, ${ingestRes.rejected} rejected by solver.`,
  };
}
