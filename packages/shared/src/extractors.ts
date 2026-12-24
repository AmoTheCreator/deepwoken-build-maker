import { BuildFocus, ExtractedBuildLink } from "./types";

const DEEPWOKEN_URL_REGEX =
  /https?:\/\/(?:www\.)?deepwoken\.co\/builder\?(?:[^\s"'<>)]*&)?id=([A-Za-z0-9_-]{3,40})/gi;

const BARE_DEEPWOKEN_REGEX =
  /deepwoken\.co\/builder\?(?:[^\s"'<>)]*&)?id=([A-Za-z0-9_-]{3,40})/gi;

/**
 * Infers PvP / PvE / Hybrid focus and activity tags from surrounding text.
 */
export function inferContextFromText(text: string): {
  category: BuildFocus;
  tags: string[];
} {
  const lower = text.toLowerCase();
  const tags: string[] = [];
  if (lower.includes("chime")) tags.push("Chime");
  if (lower.includes("gank")) tags.push("Gank");
  if (lower.includes("bossraid") || lower.includes("boss raid")) tags.push("Bossraid");
  if (lower.includes("diluvian")) tags.push("Diluvian");
  if (lower.includes("layer 2") || lower.includes("ethiron") || lower.includes("chaser")) tags.push("Layer 2");
  if (lower.includes("hellmode") || lower.includes("hell mode")) tags.push("Hellmode");
  if (lower.includes("pvp")) tags.push("PvP");
  if (lower.includes("pve")) tags.push("PvE");

  const pveSignals =
    lower.includes("pve") ||
    lower.includes("diluvian") ||
    lower.includes("layer 2") ||
    lower.includes("hellmode") ||
    lower.includes("skipper") ||
    lower.includes("boss killer");
  const pvpSignals =
    lower.includes("pvp") ||
    lower.includes("chime") ||
    lower.includes("gank") ||
    lower.includes("bossraid");

  let category: BuildFocus = "PvP";
  if (pveSignals && !pvpSignals) category = "PvE";
  else if (pveSignals && pvpSignals) category = "Hybrid";

  return { category, tags: Array.from(new Set(tags)) };
}

/**
 * Extracts all unique deepwoken.co/builder?id=... links from either:
 * 1) Plain text / Discord chat dumps / YouTube descriptions & comments
 * 2) Standard DiscordChatExporter JSON exports (`{ guild, channel, messages: [...] }`)
 */
export function extractDeepwokenBuildIds(
  input: string,
  defaultSourceLabel?: string
): ExtractedBuildLink[] {
  const results = new Map<string, ExtractedBuildLink>();
  const trimmed = input.trim();
  if (!trimmed) return [];

  // Attempt DiscordChatExporter JSON format first
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      const messages: Array<{
        content?: string;
        timestamp?: string;
        author?: { name?: string; nickname?: string };
        embeds?: Array<{ title?: string; description?: string; url?: string; fields?: Array<{ value?: string }> }>;
      }> = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.messages)
        ? parsed.messages
        : [];

      const serverName =
        parsed?.guild?.name || parsed?.channel?.name || defaultSourceLabel || "Discord Dump";

      if (messages.length > 0) {
        for (const msg of messages) {
          const embedText = (msg.embeds ?? [])
            .map((e) =>
              [e.title, e.description, e.url, ...(e.fields ?? []).map((f) => f.value)].filter(Boolean).join(" ")
            )
            .join("\n");
          const combined = `${msg.content ?? ""}\n${embedText}`;
          const matches = extractFromPlainText(combined);
          const { category, tags } = inferContextFromText(combined);
          const author = msg.author?.nickname || msg.author?.name;

          for (const m of matches) {
            if (!results.has(m.buildId)) {
              results.set(m.buildId, {
                buildId: m.buildId,
                url: `https://deepwoken.co/builder?id=${m.buildId}`,
                category,
                tags,
                contextSnippet: combined.replace(/\s+/g, " ").trim().slice(0, 180),
                authorOrServer: author ? `${serverName} (${author})` : serverName,
                publishedAt: msg.timestamp,
              });
            }
          }
        }
        return Array.from(results.values());
      }
    } catch {
      // Not valid JSON; fall through to raw text scanning
    }
  }

  // Raw text / multi-line chat dump scanning
  const lines = trimmed.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const matches = extractFromPlainText(line);
    if (matches.length === 0) continue;

    // Prefer tags on the link's own line so consecutive Discord builds don't bleed into each other;
    // fall back to previous line when a title precedes a bare URL line.
    const ownInferred = inferContextFromText(line);
    const prevLine = lines[i - 1] ?? "";
    const prevHasUrl = extractFromPlainText(prevLine).length > 0;
    const contextText =
      ownInferred.tags.length > 0 || prevHasUrl ? line : `${prevLine} ${line}`.trim();
    const { category, tags } =
      ownInferred.tags.length > 0 ? ownInferred : inferContextFromText(contextText);

    for (const m of matches) {
      if (!results.has(m.buildId)) {
        results.set(m.buildId, {
          buildId: m.buildId,
          url: `https://deepwoken.co/builder?id=${m.buildId}`,
          category,
          tags,
          contextSnippet: contextText.replace(/\s+/g, " ").slice(0, 180),
          authorOrServer: defaultSourceLabel || "Community Paste",
        });
      }
    }
  }

  return Array.from(results.values());
}

function extractFromPlainText(text: string): Array<{ buildId: string }> {
  const found: Array<{ buildId: string }> = [];
  const seen = new Set<string>();

  for (const regex of [DEEPWOKEN_URL_REGEX, BARE_DEEPWOKEN_REGEX]) {
    regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const id = match[1];
      if (id && !seen.has(id)) {
        seen.add(id);
        found.push({ buildId: id });
      }
    }
  }

  return found;
}
