export type CoreStatKey = "STR" | "FTD" | "AGL" | "INT" | "WIL" | "CHA";
export type WeaponStatKey = "HVY" | "MED" | "LHT";
export type AttunementStatKey = "FLM" | "FRS" | "THD" | "GAL" | "SDW" | "IRN" | "BLD";
export type StatKey = CoreStatKey | WeaponStatKey | AttunementStatKey;

export const CORE_STATS: CoreStatKey[] = ["STR", "FTD", "AGL", "INT", "WIL", "CHA"];
export const WEAPON_STATS: WeaponStatKey[] = ["HVY", "MED", "LHT"];
export const ATTUNEMENT_STATS: AttunementStatKey[] = ["FLM", "FRS", "THD", "GAL", "SDW", "IRN", "BLD"];
export const ALL_STATS: StatKey[] = [...CORE_STATS, ...WEAPON_STATS, ...ATTUNEMENT_STATS];

export const STAT_LABELS: Record<StatKey, string> = {
  STR: "Strength",
  FTD: "Fortitude",
  AGL: "Agility",
  INT: "Intelligence",
  WIL: "Willpower",
  CHA: "Charisma",
  HVY: "Heavy Wep.",
  MED: "Medium Wep.",
  LHT: "Light Wep.",
  FLM: "Flamecharm",
  FRS: "Frostdraw",
  THD: "Thundercall",
  GAL: "Galebreathe",
  SDW: "Shadowcast",
  IRN: "Ironsing",
  BLD: "Bloodrend",
};

export type StatMap = Record<StatKey, number>;
export type PartialStatMap = Partial<Record<StatKey, number>>;

export function createEmptyStats(): StatMap {
  return {
    STR: 0,
    FTD: 0,
    AGL: 0,
    INT: 0,
    WIL: 0,
    CHA: 0,
    HVY: 0,
    MED: 0,
    LHT: 0,
    FLM: 0,
    FRS: 0,
    THD: 0,
    GAL: 0,
    SDW: 0,
    IRN: 0,
    BLD: 0,
  };
}

export type TalentRarity = "Common" | "Rare" | "Advanced" | "Oath" | "Attunement" | "Quest";
export type WeaponClass = "Heavy" | "Medium" | "Light";
export type BuildFocus = "PvP" | "PvE" | "Hybrid";

export interface RaceAspect {
  id: string;
  name: string;
  innateStats: PartialStatMap; // e.g., +3 / +2 innate aspect bonuses tracked separately from the 330 budget
  passive: string;
  lore: string;
}

export interface Origin {
  id: string;
  name: string;
  description: string;
  recommendedFor: BuildFocus[];
}

export interface Weapon {
  id: string;
  name: string;
  weaponClass: WeaponClass;
  statReqs: PartialStatMap;
  baseDamage: number;
  swingSpeed: number;
  penetration: number;
  postureDamage: number;
  scaling: Partial<Record<StatKey, number>>;
  tags: string[];
  description: string;
  wikiUrl: string;
}

export interface Oath {
  id: string;
  name: string;
  statReqs: PartialStatMap;
  specialReqs?: string[];
  mantraSlots: { combat: number; support: number; mobility: number; wildcard: number };
  mutuallyExclusiveWith?: string[];
  forbiddenAttunements?: boolean; // e.g., Silentheart blocks attunements / mantras
  description: string;
  wikiUrl: string;
}

export interface Attunement {
  id: string;
  statKey: AttunementStatKey;
  name: string;
  color: string;
  theme: string;
  wikiUrl: string;
}

export interface Murmur {
  id: string;
  name: string;
  effect: string;
}

export interface BellResonance {
  id: string;
  name: string;
  category: "Offensive" | "Defensive" | "Utility" | "Mobility";
  effect: string;
}

export interface Enchant {
  id: string;
  name: string;
  effect: string;
  recommendedFor: BuildFocus[];
}

export interface Outfit {
  id: string;
  name: string;
  physArmor: number;
  elemArmor: number;
  hpBonus: number;
  talent?: string;
  description: string;
}

export interface Boon {
  id: string;
  name: string;
  effect: string;
}

export interface Flaw {
  id: string;
  name: string;
  effect: string;
}

export interface Traits {
  vitality: number; // 0..6
  erudition: number; // 0..6
  proficiency: number; // 0..6
  songchant: number; // 0..6
}

export const DEFAULT_TRAITS: Traits = {
  vitality: 6,
  erudition: 2,
  proficiency: 2,
  songchant: 2,
};

export interface DerivedCombatStats {
  hp: number;
  ether: number;
  sanity: number;
  posture: number;
  tempo: number;
}

export interface Talent {
  id: string;
  name: string;
  category: string;
  rarity: TalentRarity;
  statReqs: PartialStatMap;
  prerequisites?: string[]; // talent IDs required first
  mutuallyExclusiveWith?: string[]; // talent IDs that cannot coexist
  oathReq?: string; // Oath ID if oath-locked
  nerfedOnStatDrop?: boolean; // True if scaling drops sharply post-shrine (Pre-Shrine Discipline)
  isScaling?: boolean;
  tags: string[];
  description: string;
  wikiUrl: string;
}

export interface Mantra {
  id: string;
  name: string;
  type: "Combat" | "Support" | "Mobility" | "Wisp";
  attunement?: AttunementStatKey | "Attunementless" | "Oath";
  oathReq?: string;
  statReqs: PartialStatMap;
  stars: 1 | 2 | 3;
  description: string;
  wikiUrl: string;
}

export interface MetaStandardEntry {
  id: string;
  title: string;
  category: "Buff" | "Nerf" | "Rework" | "Meta Rule" | "Synergy";
  impact: "High" | "Medium" | "Low";
  summary: string;
  affectedEntities: string[];
  guidanceForAI: string;
  addedAt: string;
  patchVersion: string;
}

export interface MetaStandardsStore {
  version: string;
  lastPatchedAt: string;
  summary: string;
  entries: MetaStandardEntry[];
}

export interface DbPatchOperation {
  entityType: "talent" | "weapon" | "oath" | "mantra";
  entityId: string;
  entityName: string;
  field: "statReqs" | "baseDamage" | "description" | "nerfedOnStatDrop" | "prerequisites" | "mutuallyExclusiveWith";
  previousValue?: unknown;
  newValue: unknown;
  confidence: number; // 0..1
  sourceQuote: string;
  reason: string;
}

export interface PatchProposal {
  id: string;
  version: string;
  source: "discord_webhook" | "wiki_version_history" | "simulation";
  receivedAt: string;
  rawLog: string;
  summary: string;
  dbPatches: DbPatchOperation[];
  metaUpdates: Omit<MetaStandardEntry, "id" | "addedAt" | "patchVersion">[];
  ambiguousWarnings: string[];
}

export interface PatchHistoryRecord {
  id: string;
  version: string;
  appliedAt: string;
  mode: "all" | "meta_only";
  approvedBy: string;
  source: PatchProposal["source"];
  summary: string;
  appliedDbPatches: DbPatchOperation[];
  appliedMetaUpdates: MetaStandardEntry[];
}

export interface GameDatabase {
  metaVersion: string;
  lastUpdated: string;
  races: RaceAspect[];
  origins: Origin[];
  weapons: Weapon[];
  oaths: Oath[];
  attunements: Attunement[];
  murmurs: Murmur[];
  bells: BellResonance[];
  enchants: Enchant[];
  outfits?: Outfit[];
  boons?: Boon[];
  flaws?: Flaw[];
  talents: Talent[];
  mantras: Mantra[];
}

export type MechanicBan =
  | "no_shrine_of_order"
  | "no_attunementless"
  | "no_heretics_sutra"
  | "no_multi_attunement";

export interface FilterConstraints {
  // Hard Constraints (Enforced deterministically by Solver)
  focus?: BuildFocus;
  lockedRaceId?: string;
  lockedOriginId?: string;
  lockedWeaponClass?: WeaponClass;
  lockedWeaponId?: string;
  lockedOathId?: string;
  lockedPrimaryAttunement?: AttunementStatKey | "Attunementless";
  lockedSecondaryAttunement?: AttunementStatKey;
  mandatoryTalentIds: string[];
  bannedOathIds: string[];
  bannedWeaponIds: string[];
  bannedTalentIds: string[];
  mechanicBans: MechanicBan[];
  maxShrinePower: number; // 8..19
  allowShrineOfMastery: boolean;

  // Meta Guardrails
  enforceNoDeadStats: boolean;
  survivabilityFloorFortitude: number; // 0, 40, or 50
  enforceLevel5Mantra: boolean; // 80 primary attunement post-shrine
  enforcePreShrineDiscipline: boolean; // Reject nerfedOnStatDrop pre-shrine if dropped
  followLatestWeeklyMeta: boolean;

  // Custom Freeform Rules
  customDoRules: string[];
  customDontRules: string[];
}

export const DEFAULT_FILTER_CONSTRAINTS: FilterConstraints = {
  focus: "PvP",
  mandatoryTalentIds: [],
  bannedOathIds: [],
  bannedWeaponIds: [],
  bannedTalentIds: [],
  mechanicBans: [],
  maxShrinePower: 15,
  allowShrineOfMastery: true,
  enforceNoDeadStats: true,
  survivabilityFloorFortitude: 50,
  enforceLevel5Mantra: true,
  enforcePreShrineDiscipline: true,
  followLatestWeeklyMeta: true,
  customDoRules: [],
  customDontRules: [],
};

export interface BuildInput {
  title: string;
  focus: BuildFocus;
  raceId: string;
  originId: string;
  weaponId: string;
  oathId: string;
  oathTakenPreShrine?: boolean;
  attunements: AttunementStatKey[];
  murmurId: string;
  bellId: string;
  enchantId: string;
  outfitId?: string;
  boonIds?: string[];
  flawIds?: string[];
  traits?: Traits;
  useShrineOfOrder: boolean;
  preShrineInvested: PartialStatMap;
  postShrineInvested: PartialStatMap;
  shrineOfMasteryAdjustments?: PartialStatMap; // Negative adjustments e.g. { CHA: -3 }
  preShrineTalentIds: string[];
  postShrineTalentIds: string[];
  mantraIds: string[];
}

export interface SolverIssue {
  code: string;
  severity: "error" | "warning";
  message: string;
  stat?: StatKey;
  entityId?: string;
}

export interface MissingRequirement {
  entityType: "talent" | "weapon" | "oath" | "mantra";
  entityId: string;
  entityName: string;
  phase: "pre-shrine" | "post-shrine";
  missingStats: PartialStatMap;
  missingPrerequisites?: string[];
}

export interface ProgressionStep {
  powerRange: string;
  phase: "Creation" | "Pre-Shrine" | "Shrine of Order" | "Post-Shrine" | "Endgame";
  title: string;
  details: string;
}

export interface SolverResult {
  valid: boolean;
  errors: SolverIssue[];
  warnings: SolverIssue[];
  pointsUsed: number;
  pointsRemaining: number;
  maxBudget: number;
  innatePointsTotal: number;
  powerAtShrine: number;
  finalPower: number;
  baseStats: StatMap;
  preShrineInvested: StatMap;
  preShrineStats: StatMap;
  afterShrineStats: StatMap;
  afterMasteryStats: StatMap;
  postShrineInvested: StatMap;
  postShrineStats: StatMap;
  shrineDeltas: StatMap;
  unlockedTalents: string[];
  missingReqs: MissingRequirement[];
  progressionPlan: ProgressionStep[];
  derivedStats?: DerivedCombatStats;
}

export interface WikiChunk {
  id: string;
  pageTitle: string;
  section: string;
  category: string;
  url: string;
  content: string;
  keywords: string[];
  updatedAt: string;
}

export interface WikiCitation {
  pageTitle: string;
  section: string;
  url: string;
  snippet: string;
  relevanceReason: string;
}

export interface AiBuildBlueprint {
  title: string;
  focus: BuildFocus;
  raceId: string;
  originId: string;
  weaponId: string;
  oathId: string;
  attunements: AttunementStatKey[];
  murmurId: string;
  bellId: string;
  enchantId: string;
  outfitId?: string;
  boonIds?: string[];
  flawIds?: string[];
  traits?: Traits;
  useShrineOfOrder: boolean;
  preShrineTalentIds: string[];
  postShrineTalentIds: string[];
  preShrineTargetStats?: PartialStatMap;
  postShrineTargetStats?: PartialStatMap;
  shrineOfMasteryAdjustments?: PartialStatMap;
  mantraIds: string[];
  synergyNotes: string[];
  reasoning: string;
  wikiCitations: WikiCitation[];
}

export interface AgentProgressEvent {
  type: "status" | "tool" | "retry" | "complete" | "error";
  step: string;
  detail?: string;
  attempt?: number;
  maxAttempts?: number;
  payload?: GeneratedBuildResponse;
}

export type MetaBuildSource = "youtube" | "discord_feed" | "discord_inbox" | "reddit" | "community_paste";

export interface ExtractedBuildLink {
  buildId: string;
  url: string;
  category: BuildFocus;
  tags: string[];
  contextSnippet: string;
  authorOrServer: string;
  publishedAt?: string;
}

export interface VerifiedMetaBuild {
  buildId: string;
  title: string;
  source: MetaBuildSource;
  creatorOrServer: string;
  sourceUrl?: string;
  builderUrl: string;
  publishedAt: string;
  ingestedAt: string;
  stale: boolean;
  trustWeight: number;
  category: BuildFocus;
  tags: string[];
  raceId: string;
  originId: string;
  oath: string;
  weapon: string;
  attunements: AttunementStatKey[];
  murmurId: string;
  bellId: string;
  enchantId: string;
  outfitId?: string;
  useShrineOfOrder: boolean;
  preShrineStats: StatMap;
  postShrineStats: StatMap;
  preShrineInvested: PartialStatMap;
  postShrineInvested: PartialStatMap;
  preShrineTalents: string[];
  postShrineTalents: string[];
  talents: string[];
  mantras: string[];
  traits: Traits;
  boonIds?: string[];
  flawIds?: string[];
  pointsUsed: number;
  powerAtShrine: number;
  notes?: string;
}

export type TalentPickTier = "S-Tier / Core" | "Strong Synergy" | "Situational" | "Filler / Avoid";

export interface TalentPickRateStat {
  talentId: string;
  talentName: string;
  category: string;
  rarity: TalentRarity;
  overallPickRate: number; // 0..1 weighted pick rate across eligible builds
  conditionalPickRate: number; // 0..1 weighted pick rate when stat reqs are met
  eligibleWeight: number;
  pickedWeight: number;
  pickedCount: number;
  eligibleCount: number;
  tier: TalentPickTier;
}

export interface MinedStatCore {
  id: string;
  label: string;
  focus: BuildFocus;
  preShrineCore: PartialStatMap;
  typicalPostShrine: PartialStatMap;
  frequency: number;
  weightedScore: number;
  sampleBuildIds: string[];
  commonOaths: string[];
  commonTalents: string[];
}

export interface MetaIntelligenceReport {
  computedAt: string;
  windowDays: number;
  totalVerifiedBuilds: number;
  active30DayBuilds: number;
  staleBuilds: number;
  sourceBreakdown: Record<MetaBuildSource, number>;
  focusBreakdown: Record<BuildFocus, number>;
  pvpTalentTiers: TalentPickRateStat[];
  pveTalentTiers: TalentPickRateStat[];
  statCores: MinedStatCore[];
}

export interface MetaBuildReference {
  buildId: string;
  title: string;
  source: MetaBuildSource;
  creatorOrServer: string;
  sourceUrl?: string;
  builderUrl: string;
  publishedAt: string;
  category: BuildFocus;
  oath: string;
  weapon: string;
  attunements: AttunementStatKey[];
  similarityScore: number;
}

export interface MetaSourcesConfig {
  windowDays: number;
  engagement: {
    minViews: number;
    minLikeRatio: number;
  };
  excludeKeywords: string[];
  priorityChannels: Array<{
    handle: string;
    name: string;
    focus: BuildFocus;
    trustWeight: number;
  }>;
  searchQueries: string[];
}

export interface TrainingJsonlRecord {
  messages: Array<{
    role: "system" | "user" | "assistant";
    content: string;
  }>;
  metadata?: {
    buildId: string;
    source: MetaBuildSource;
    creatorOrServer: string;
    category: BuildFocus;
  };
}

export interface GeneratedBuildResponse {
  build: BuildInput;
  solver: SolverResult;
  blueprint: AiBuildBlueprint;
  metaVersion: string;
  attemptsUsed: number;
  toolTrace: Array<{ tool: string; summary: string }>;
  metaReferences?: MetaBuildReference[];
}
