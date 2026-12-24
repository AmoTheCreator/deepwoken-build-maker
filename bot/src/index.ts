import "dotenv/config";
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  Client,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  TextChannel,
} from "discord.js";
import { PatchProposal } from "@deepwoken/shared";
import { PatchDebounceBuffer } from "./buffer";
import { parsePatchLog } from "./parser";
import { syncApprovedPatch } from "./syncClient";

const DISCORD_BOT_TOKEN = process.env.DISCORD_BOT_TOKEN;
const PATCH_FEED_CHANNEL_ID = process.env.PATCH_FEED_CHANNEL_ID;
const ADMIN_REVIEW_CHANNEL_ID = process.env.ADMIN_REVIEW_CHANNEL_ID;
const ADMIN_ROLE_ID = process.env.ADMIN_ROLE_ID;
const PATCH_DEBOUNCE_MS = Number(process.env.PATCH_DEBOUNCE_MS || 150_000);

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
    .setColor(0xc8ab6e)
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

async function startBot() {
  if (!DISCORD_BOT_TOKEN || !PATCH_FEED_CHANNEL_ID || !ADMIN_REVIEW_CHANNEL_ID) {
    console.error(
      "[deepwoken-bot] Missing required env vars: DISCORD_BOT_TOKEN, PATCH_FEED_CHANNEL_ID, ADMIN_REVIEW_CHANNEL_ID."
    );
    console.error("[deepwoken-bot] Tip: run `npm run bot:simulate-patch` to test the full pipeline locally without a Discord token.");
    process.exit(1);
  }

  // Mandatory discord.js intents for Announcement Channel Following ingestion
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
    ],
  });

  let buffer: PatchDebounceBuffer | null = null;

  client.once(Events.ClientReady, (readyClient) => {
    console.log(`[deepwoken-bot] Logged in as ${readyClient.user.tag}`);
    console.log(
      `[deepwoken-bot] Watching #patch-feed (${PATCH_FEED_CHANNEL_ID}) with ${PATCH_DEBOUNCE_MS}ms debounce window.`
    );

    buffer = new PatchDebounceBuffer({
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

  // CRITICAL: Do NOT filter out message.author.bot or message.webhookId here —
  // followed Discord Announcement posts arrive as webhook messages (author.bot === true, webhookId != null).
  client.on(Events.MessageCreate, (message) => {
    if (!buffer) return;
    if (message.channelId !== PATCH_FEED_CHANNEL_ID) return;
    if (message.author.id === client.user?.id) return;

    const accepted = buffer.ingest({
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
        `[deepwoken-bot] Buffered message ${message.id} (webhook=${Boolean(message.webhookId)}, pending=${buffer.getPendingCount()})`
      );
    }
  });

  client.on(Events.InteractionCreate, async (interaction) => {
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
        .setColor(0xb84a4a)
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
        .setColor(0x46b3a8)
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

// Only auto-start when invoked directly as entrypoint
if (import.meta.url === `file://${process.argv[1]}`) {
  void startBot();
}
