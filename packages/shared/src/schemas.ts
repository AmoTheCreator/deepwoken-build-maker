import { z } from "zod";
import { ALL_STATS, ATTUNEMENT_STATS } from "./types";

export const statKeySchema = z.enum(ALL_STATS as [string, ...string[]]);
export const attunementKeySchema = z.enum(ATTUNEMENT_STATS as [string, ...string[]]);

export const partialStatMapSchema = z.record(statKeySchema, z.number().int().min(-3).max(100));

export const dbPatchOperationSchema = z.object({
  entityType: z.enum(["talent", "weapon", "oath", "mantra"]),
  entityId: z.string().min(1),
  entityName: z.string().min(1),
  field: z.enum([
    "statReqs",
    "baseDamage",
    "description",
    "nerfedOnStatDrop",
    "prerequisites",
    "mutuallyExclusiveWith",
  ]),
  previousValue: z.unknown().optional(),
  newValue: z.unknown(),
  confidence: z.number().min(0).max(1),
  sourceQuote: z.string().min(1),
  reason: z.string().min(1),
});

export const metaUpdateDraftSchema = z.object({
  title: z.string().min(1),
  category: z.enum(["Buff", "Nerf", "Rework", "Meta Rule", "Synergy"]),
  impact: z.enum(["High", "Medium", "Low"]),
  summary: z.string().min(1),
  affectedEntities: z.array(z.string()),
  guidanceForAI: z.string().min(1),
});

export const applyPatchPayloadSchema = z.object({
  proposalId: z.string().min(1),
  version: z.string().min(1),
  mode: z.enum(["all", "meta_only"]),
  approvedBy: z.string().min(1),
  source: z.enum(["discord_webhook", "wiki_version_history", "simulation"]),
  summary: z.string().min(1),
  dbPatches: z.array(dbPatchOperationSchema),
  metaUpdates: z.array(metaUpdateDraftSchema),
});

export type ApplyPatchPayload = z.infer<typeof applyPatchPayloadSchema>;

export const filterConstraintsSchema = z.object({
  focus: z.enum(["PvP", "PvE", "Hybrid"]).optional(),
  lockedRaceId: z.string().optional(),
  lockedOriginId: z.string().optional(),
  lockedWeaponClass: z.enum(["Heavy", "Medium", "Light"]).optional(),
  lockedWeaponId: z.string().optional(),
  lockedOathId: z.string().optional(),
  lockedPrimaryAttunement: z.union([attunementKeySchema, z.literal("Attunementless")]).optional(),
  lockedSecondaryAttunement: attunementKeySchema.optional(),
  mandatoryTalentIds: z.array(z.string()).default([]),
  bannedOathIds: z.array(z.string()).default([]),
  bannedWeaponIds: z.array(z.string()).default([]),
  bannedTalentIds: z.array(z.string()).default([]),
  mechanicBans: z
    .array(
      z.enum([
        "no_shrine_of_order",
        "no_attunementless",
        "no_heretics_sutra",
        "no_multi_attunement",
      ])
    )
    .default([]),
  maxShrinePower: z.number().int().min(8).max(19).default(15),
  allowShrineOfMastery: z.boolean().default(true),
  enforceNoDeadStats: z.boolean().default(true),
  survivabilityFloorFortitude: z.number().int().min(0).max(100).default(50),
  enforceLevel5Mantra: z.boolean().default(true),
  enforcePreShrineDiscipline: z.boolean().default(true),
  followLatestWeeklyMeta: z.boolean().default(true),
  customDoRules: z.array(z.string()).default([]),
  customDontRules: z.array(z.string()).default([]),
});

export const traitsSchema = z.object({
  vitality: z.number().int().min(0).max(6),
  erudition: z.number().int().min(0).max(6),
  proficiency: z.number().int().min(0).max(6),
  songchant: z.number().int().min(0).max(6),
});

export const buildInputSchema = z.object({
  title: z.string().default("Untitled Deepwoken Build"),
  focus: z.enum(["PvP", "PvE", "Hybrid"]).default("PvP"),
  raceId: z.string().min(1),
  originId: z.string().min(1),
  weaponId: z.string().min(1),
  oathId: z.string().min(1),
  oathTakenPreShrine: z.boolean().optional(),
  attunements: z.array(attunementKeySchema),
  murmurId: z.string().min(1),
  bellId: z.string().min(1),
  enchantId: z.string().min(1),
  outfitId: z.string().optional(),
  boonIds: z.array(z.string()).max(2).optional(),
  flawIds: z.array(z.string()).max(2).optional(),
  traits: traitsSchema.optional(),
  useShrineOfOrder: z.boolean(),
  preShrineInvested: partialStatMapSchema,
  postShrineInvested: partialStatMapSchema,
  shrineOfMasteryAdjustments: partialStatMapSchema.optional(),
  preShrineTalentIds: z.array(z.string()),
  postShrineTalentIds: z.array(z.string()),
  mantraIds: z.array(z.string()),
});

export const ingestBuildItemSchema = z.object({
  buildId: z.string().min(3),
  source: z.enum(["youtube", "discord_feed", "discord_inbox", "reddit", "community_paste"]),
  creatorOrServer: z.string().min(1),
  sourceUrl: z.string().optional(),
  publishedAt: z.string().optional(),
  trustWeight: z.number().min(0.1).max(5).optional(),
  category: z.enum(["PvP", "PvE", "Hybrid"]).optional(),
  tags: z.array(z.string()).optional(),
  notes: z.string().optional(),
  // Optional pre-normalized BuildInput (if already fetched/validated by bot or seed)
  buildInput: buildInputSchema.optional(),
});

export const ingestBuildsPayloadSchema = z.object({
  submittedBy: z.string().min(1),
  source: z.enum(["youtube", "discord_feed", "discord_inbox", "reddit", "community_paste"]),
  items: z.array(ingestBuildItemSchema).min(1),
});

export type IngestBuildsPayload = z.infer<typeof ingestBuildsPayloadSchema>;
