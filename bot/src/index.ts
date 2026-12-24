import "dotenv/config";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ChatInputCommandInteraction,
  Client,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  SlashCommandBuilder,
  TextChannel,
} from "discord.js";
import { PatchProposal } from "@deepwoken/shared";
import { PatchDebounceBuffer } from "./buffer";
import {
  collectLinksFromDiscordPayload,
  syncExtractedBuildsToWebsite,
} from "./buildCollector";
import { parsePatchLog } from "./parser";
import { syncApprovedPatch } from "./syncClient";

const DISCORD_BOT_TOKEN = process.env.DISCORD_BOT_TOKEN;
const PATCH_FEED_CHANNEL_ID = process.env.PATCH_FEED_CHANNEL_ID;
const ADMIN_REVIEW_CHANNEL_ID = process.env.ADMIN_REVIEW_CHANNEL_ID;
const ADMIN_ROLE_ID = process.env.ADMIN_ROLE_ID;
const PATCH_DEBOUNCE_MS = Number(process.env.PATCH_DEBOUNCE_MS || 150_000);

// ToS-safe Community Build Server collectors:
// 1) Comma-separated Announcement Channel Following feeds (#community-builds-feed)
const BUILD_FEED_CHANNEL_IDS = new Set(
  (process.env.BUILD_FEED_CHANNEL_IDS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
);
// 2) Private #build-inbox channel where owner pastes chat dumps or uploads DiscordChatExporter JSON/.txt files
const BUILD_INBOX_CHANNEL_ID = process.env.BUILD_INBOX_CHANNEL_ID?.trim() || "";

const pendingProposals = new Map<string, PatchProposal>();

export function buildReviewEmbed(proposal: PatchProposal): EmbedBuilder {
  const dbLines =
    proposal.dbPatches.length > 0
      ? proposal.dbPatches
          .map(
            (p) =>
              `• **${p.entityName}** (\`${p.entityType}.${p.field}\`): \`${JSON.stringify(
                p.previousValue ?? "—"
              )}\` → \`${JSON.stringify(p.newValue)}\` (${Math.round(p.confidence * 100)}%)`
          )
          .join("\n")
      : "_No explicit stat/requirement DB patches detected._";

  const metaLines =
    proposal.metaUpdates.length > 0
      ? proposal.metaUpdates
          .slice(0, 8)
          .map((m) => `• **[${m.category}] ${m.title}** — ${m.summary.slice(0, 120)}`)
          .join("\n")
      : "_No meta standard updates detected._";

  const embed = new EmbedBuilder()
    .setTitle(`Deepwoken Patch Review — ${proposal.version}`)
    .setDescription(proposal.summary)
    .setColor(0xc4b282)
    .addFields(
      { name: `Hard DB Updates (${proposal.dbPatches.length})`, value: dbLines.slice(0, 1024) },
      { name: `Rolling Meta Updates (${proposal.metaUpdates.length})`, value: metaLines.slice(0, 1024) }
    )
    .setFooter({ text: `Proposal ID: ${proposal.id} • Source: ${proposal.source}` })
    .setTimestamp(new Date(proposal.receivedAt));

  if (proposal.ambiguousWarnings.length > 0) {
    embed.addFields({
      name: `Ambiguous Lines (${proposal.ambiguousWarnings.length})`,
      value: proposal.ambiguousWarnings.slice(0, 5).join("\n").slice(0, 1024),
    });
  }

  return embed;
}

export function buildReviewButtons(proposalId: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`patch_approve_all:${proposalId}`)
      .setLabel("Approve & Sync All")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`patch_meta_only:${proposalId}`)
      .setLabel("Meta Notes Only")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`patch_reject:${proposalId}`)
      .setLabel("Reject")
      .setStyle(ButtonStyle.Danger)
  );
}

export function buildIngestSummaryEmbed(
  title: string,
  summary: { extractedCount: number; added: number; duplicates: number; rejected: number; addedIds: string[]; error?: string }
): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(title)
    .setColor(summary.error ? 0xb55050 : summary.added > 0 ? 0x5a9e96 : 0xc4b282)
    .setDescription(
      summary.error
        ? `Sync error: ${summary.error}`
        : `**${summary.added} added**, **${summary.duplicates} duplicates skipped**, **${summary.rejected} invalid/non-Power-20 rejected** (from ${summary.extractedCount} extracted links).`
    )
    .setTimestamp();

  if (summary.addedIds.length > 0) {
    embed.addFields({
      name: "Newly Verified Build IDs",
      value: summary.addedIds
        .slice(0, 12)
        .map((id) => `• https://deepwoken.co/builder?id=${id}`)
        .join("\n"),
    });
  }

  return embed;
}

async function fetchTextAttachments(
  attachments: Iterable<{ name?: string | null; url: string; contentType?: string | null }>
): Promise<string[]> {
  const texts: string[] = [];
  for (const att of attachments) {
    const name = (att.name || "").toLowerCase();
    const isText =
      name.endsWith(".txt") ||
      name.endsWith(".json") ||
      name.endsWith(".md") ||
      (att.contentType ?? "").startsWith("text/") ||
      (att.contentType ?? "").includes("json");
    if (!isText) continue;
    try {
      const res = await fetch(att.url, { signal: AbortSignal.timeout(8000) });
      if (res.ok) texts.push(await res.text());
    } catch {
      // ignore unreachable attachment
    }
  }
  return texts;
}

async function handleIngestSlashCommand(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply({ ephemeral: true });
  const text = interaction.options.getString("text") ?? "";
  const sourceLabel = interaction.options.getString("server") ?? `Discord /ingest (${interaction.user.tag})`;
  const attachment = interaction.options.getAttachment("file");

  const attachmentTexts = attachment ? await fetchTextAttachments([attachment]) : [];
  const links = collectLinksFromDiscordPayload({
    channelId: interaction.channelId,
    authorId: interaction.user.id,
    authorTag: interaction.user.tag,
    authorBot: false,
    content: text,
    attachmentTexts,
    sourceLabel,
  });

  const summary = await syncExtractedBuildsToWebsite({
    links,
    source: "discord_inbox",
    submittedBy: interaction.user.tag,
  });

  await interaction.editReply({
    embeds: [buildIngestSummaryEmbed("Deepwoken Meta-Build Ingestion", summary)],
  });
}

async function startBot() {
  if (!DISCORD_BOT_TOKEN || !PATCH_FEED_CHANNEL_ID || !ADMIN_REVIEW_CHANNEL_ID) {
    console.error(
      "[deepwoken-bot] Missing required env vars: DISCORD_BOT_TOKEN, PATCH_FEED_CHANNEL_ID, ADMIN_REVIEW_CHANNEL_ID."
    );
    console.error(
      "[deepwoken-bot] Tip: run `npm run bot:simulate-patch` to test patch syncing locally without a Discord token."
    );
    process.exit(1);
  }

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
    ],
  });

  let patchBuffer: PatchDebounceBuffer | null = null;

  client.once(Events.ClientReady, async (readyClient) => {
    console.log(`[deepwoken-bot] Logged in as ${readyClient.user.tag}`);
    console.log(
      `[deepwoken-bot] Watching #patch-feed (${PATCH_FEED_CHANNEL_ID}), build feeds (${BUILD_FEED_CHANNEL_IDS.size}), and #build-inbox (${BUILD_INBOX_CHANNEL_ID || "disabled"}).`
    );

    // Register /ingest slash command on connected guilds
    const ingestCmd = new SlashCommandBuilder()
      .setName("ingest")
      .setDescription("Scan pasted text or a .txt/.json Discord export for deepwoken.co builds and sync to Meta Library")
      .addStringOption((opt) =>
        opt.setName("text").setDescription("Links or pasted Discord build chat messages").setRequired(false)
      )
      .addAttachmentOption((opt) =>
        opt.setName("file").setDescription("Optional .txt or DiscordChatExporter .json export file").setRequired(false)
      )
      .addStringOption((opt) =>
        opt.setName("server").setDescription("Source server or creator label (e.g. Skipper Gripper PvE)").setRequired(false)
      );

    for (const guild of readyClient.guilds.cache.values()) {
      await guild.commands.create(ingestCmd).catch(() => {});
    }

    patchBuffer = new PatchDebounceBuffer({
      patchFeedChannelId: PATCH_FEED_CHANNEL_ID,
      botUserId: readyClient.user.id,
      debounceMs: PATCH_DEBOUNCE_MS,
      onFlush: async (batch) => {
        console.log(
          `[deepwoken-bot] Flushed ${batch.messageIds.length} message(s) from #patch-feed. Parsing...`
        );
        const proposal = await parsePatchLog(batch.combinedLog, "discord_webhook");
        pendingProposals.set(proposal.id, proposal);

        const reviewChannel = await readyClient.channels.fetch(ADMIN_REVIEW_CHANNEL_ID);
        if (reviewChannel && reviewChannel.isTextBased()) {
          await (reviewChannel as TextChannel).send({
            embeds: [buildReviewEmbed(proposal)],
            components: [buildReviewButtons(proposal.id)],
          });
          console.log(`[deepwoken-bot] Posted proposal ${proposal.id} to #admin-review.`);
        }
      },
    });
  });

  client.on(Events.MessageCreate, async (message) => {
    if (message.author.id === client.user?.id) return;

    // 1. Weekly Patch-Note Feed (accepts followed announcement webhooks!)
    if (patchBuffer && message.channelId === PATCH_FEED_CHANNEL_ID) {
      const accepted = patchBuffer.ingest({
        id: message.id,
        channelId: message.channelId,
        content: message.content,
        createdTimestamp: message.createdTimestamp,
        authorId: message.author.id,
        authorBot: message.author.bot,
        webhookId: message.webhookId,
      });
      if (accepted) {
        console.log(
          `[deepwoken-bot] Buffered patch message ${message.id} (webhook=${Boolean(message.webhookId)}, pending=${patchBuffer.getPendingCount()})`
        );
      }
      return;
    }

    // 2. Announcement Channel Following Build Feeds (#community-builds-feed)
    if (BUILD_FEED_CHANNEL_IDS.has(message.channelId)) {
      if (message.author.bot && !message.webhookId) return;
      const embedText = message.embeds
        .map((e) => [e.title, e.description, e.url, ...e.fields.map((f) => f.value)].filter(Boolean).join(" "))
        .join("\n");
      const links = collectLinksFromDiscordPayload({
        channelId: message.channelId,
        authorId: message.author.id,
        authorTag: message.author.username,
        authorBot: message.author.bot,
        webhookId: message.webhookId,
        content: message.content,
        embedText,
        sourceLabel: message.author.username || "Followed Build Server",
      });
      if (links.length > 0) {
        const res = await syncExtractedBuildsToWebsite({
          links,
          source: "discord_feed",
          submittedBy: `FollowedFeed:${message.author.username}`,
        });
        console.log(
          `[deepwoken-bot] #community-builds-feed synced: ${res.added} added, ${res.duplicates} dupes, ${res.rejected} rejected.`
        );
      }
      return;
    }

    // 3. Private #build-inbox collector (pasted dumps & .txt/.json attachments)
    if (BUILD_INBOX_CHANNEL_ID && message.channelId === BUILD_INBOX_CHANNEL_ID) {
      if (message.author.bot) return;
      const attachmentTexts = await fetchTextAttachments(message.attachments.values());
      const links = collectLinksFromDiscordPayload({
        channelId: message.channelId,
        authorId: message.author.id,
        authorTag: message.author.tag,
        authorBot: false,
        content: message.content,
        attachmentTexts,
        sourceLabel: `Discord #build-inbox (${message.author.username})`,
      });
      if (links.length === 0) return;

      const summary = await syncExtractedBuildsToWebsite({
        links,
        source: "discord_inbox",
        submittedBy: message.author.tag,
      });
      await message.reply({
        embeds: [buildIngestSummaryEmbed("Build Inbox Collector Summary", summary)],
      });
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    if (interaction.isChatInputCommand() && interaction.commandName === "ingest") {
      await handleIngestSlashCommand(interaction);
      return;
    }

    if (!interaction.isButton()) return;
    const btn = interaction as ButtonInteraction;

    if (ADMIN_ROLE_ID && btn.inCachedGuild()) {
      if (!btn.member.roles.cache.has(ADMIN_ROLE_ID)) {
        await btn.reply({ content: "Only configured Deepwoken Forge Admins can approve patches.", ephemeral: true });
        return;
      }
    }

    const [action, proposalId] = btn.customId.split(":");
    if (!proposalId || !action.startsWith("patch_")) return;

    const proposal = pendingProposals.get(proposalId);
    if (!proposal) {
      await btn.reply({ content: `Proposal ${proposalId} has expired or was already processed.`, ephemeral: true });
      return;
    }

    if (action === "patch_reject") {
      pendingProposals.delete(proposalId);
      const rejectedEmbed = EmbedBuilder.from(btn.message.embeds[0])
        .setColor(0xb55050)
        .setFooter({ text: `REJECTED by ${btn.user.tag} • Proposal ${proposalId}` });
      await btn.update({ embeds: [rejectedEmbed], components: [] });
      console.log(`[deepwoken-bot] Proposal ${proposalId} rejected by ${btn.user.tag}.`);
      return;
    }

    const mode = action === "patch_approve_all" ? "all" : "meta_only";
    await btn.deferUpdate();

    const syncRes = await syncApprovedPatch({
      proposal,
      mode,
      approvedBy: btn.user.tag,
    });

    if (syncRes.ok) {
      pendingProposals.delete(proposalId);
      const syncedEmbed = EmbedBuilder.from(btn.message.embeds[0])
        .setColor(0x5a9e96)
        .setFooter({
          text: `SYNCED (${mode === "all" ? "DB + Meta" : "Meta Only"}) by ${btn.user.tag} • ${proposal.version}`,
        });
      await btn.editReply({ embeds: [syncedEmbed], components: [] });
      console.log(`[deepwoken-bot] Proposal ${proposalId} synced (${mode}) by ${btn.user.tag}.`);
    } else {
      await btn.followUp({
        content: `Failed to sync proposal ${proposalId} to website: ${syncRes.error}`,
        ephemeral: true,
      });
    }
  });

  await client.login(DISCORD_BOT_TOKEN);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  void startBot();
}
