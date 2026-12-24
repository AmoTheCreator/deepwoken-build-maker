import {
  ExtractedBuildLink,
  IngestBuildsPayload,
  MetaBuildSource,
  SEED_GAME_DB,
  extractDeepwokenBuildIds,
  normalizeDeepwokenCoApiPayload,
  solveBuild,
} from "@deepwoken/shared";
import {
  PATCH_SIGNATURE_HEADER,
  PATCH_TIMESTAMP_HEADER,
  signPatchPayload,
} from "@deepwoken/shared/hmac";

export interface BuildCollectorMessage {
  channelId: string;
  authorId: string;
  authorTag: string;
  authorBot: boolean;
  webhookId?: string | null;
  content: string;
  embedText?: string;
  attachmentTexts?: string[];
  sourceLabel?: string;
}

export interface BuildIngestSummary {
  extractedCount: number;
  added: number;
  duplicates: number;
  rejected: number;
  addedIds: string[];
  error?: string;
}

/**
 * Extracts all deepwoken.co/builder?id=... links from a Discord message (content + embeds + .txt/.json attachments).
 */
export function collectLinksFromDiscordPayload(
  msg: BuildCollectorMessage
): ExtractedBuildLink[] {
  const combinedParts = [msg.content, msg.embedText ?? "", ...(msg.attachmentTexts ?? [])].filter(Boolean);
  const byId = new Map<string, ExtractedBuildLink>();
  const label = msg.sourceLabel || msg.authorTag || "Discord Build Server";

  for (const part of combinedParts) {
    for (const item of extractDeepwokenBuildIds(part, label)) {
      if (!byId.has(item.buildId)) {
        byId.set(item.buildId, item);
      }
    }
  }
  return Array.from(byId.values());
}

/**
 * Fetches & validates builds via api.deepwoken.co + solver.ts (when reachable),
 * then signs and POSTs to POST /api/meta/ingest-builds using HMAC-SHA256.
 */
export async function syncExtractedBuildsToWebsite(options: {
  links: ExtractedBuildLink[];
  source: MetaBuildSource;
  submittedBy: string;
  webApiUrl?: string;
  secret?: string;
  prefetchFromApi?: boolean;
}): Promise<BuildIngestSummary> {
  if (options.links.length === 0) {
    return { extractedCount: 0, added: 0, duplicates: 0, rejected: 0, addedIds: [] };
  }

  const webApiUrl = (options.webApiUrl || process.env.WEB_API_URL || "http://localhost:3000").replace(/\/$/, "");
  const secret = options.secret || process.env.ADMIN_SYNC_SECRET || "deepwoken-local-dev-secret-change-me";
  const prefetch = options.prefetchFromApi ?? true;

  const items: IngestBuildsPayload["items"] = [];
  let preRejected = 0;

  for (const link of options.links) {
    let buildInput: IngestBuildsPayload["items"][number]["buildInput"];

    if (prefetch) {
      try {
        const res = await fetch(`https://api.deepwoken.co/build?id=${encodeURIComponent(link.buildId)}`, {
          signal: AbortSignal.timeout(4500),
          headers: { Accept: "application/json" },
        });
        if (res.ok) {
          const raw = (await res.json()) as Record<string, unknown>;
          const normalized = normalizeDeepwokenCoApiPayload(raw, SEED_GAME_DB, link.category);
          const solved = solveBuild(normalized, SEED_GAME_DB);
          if (solved.finalPower < 20 || solved.pointsUsed > 330) {
            preRejected++;
            continue;
          }
          buildInput = normalized;
        }
      } catch {
        // Let server attempt fetch/cache lookup
      }
    }

    items.push({
      buildId: link.buildId,
      source: options.source,
      creatorOrServer: link.authorOrServer,
      publishedAt: link.publishedAt || new Date().toISOString(),
      trustWeight: options.source === "discord_feed" ? 1.8 : 1.6,
      category: link.category,
      tags: link.tags,
      notes: link.contextSnippet,
      buildInput,
    });
  }

  if (items.length === 0) {
    return {
      extractedCount: options.links.length,
      added: 0,
      duplicates: 0,
      rejected: preRejected,
      addedIds: [],
    };
  }

  const payload: IngestBuildsPayload = {
    submittedBy: options.submittedBy,
    source: options.source,
    items,
  };
  const rawBody = JSON.stringify(payload);
  const { timestamp, signature } = signPatchPayload(rawBody, secret);

  const res = await fetch(`${webApiUrl}/api/meta/ingest-builds`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      [PATCH_SIGNATURE_HEADER]: signature,
      [PATCH_TIMESTAMP_HEADER]: timestamp,
    },
    body: rawBody,
  });

  const data = (await res.json().catch(() => ({}))) as {
    added?: number;
    duplicates?: number;
    rejected?: number;
    addedIds?: string[];
    error?: string;
  };

  if (!res.ok) {
    return {
      extractedCount: options.links.length,
      added: 0,
      duplicates: 0,
      rejected: preRejected,
      addedIds: [],
      error: data.error || `HTTP ${res.status}`,
    };
  }

  return {
    extractedCount: options.links.length,
    added: data.added ?? 0,
    duplicates: data.duplicates ?? 0,
    rejected: (data.rejected ?? 0) + preRejected,
    addedIds: data.addedIds ?? [],
  };
}
