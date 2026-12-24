import { WikiChunk } from "../types";

export const SEED_WIKI_CHUNKS: WikiChunk[] = [
  {
    id: "wiki-shrine-of-order-mechanics",
    pageTitle: "Shrine of Order",
    section: "Mechanics & Redistribution Formula",
    category: "Shrines",
    url: "https://deepwoken.fandom.com/wiki/Shrine_of_Order",
    content:
      "The Shrine of Order located in the Temple of Hearts (Starswept Valley) requires at least Power 8 and no active Oath (Oathless is permitted). Upon activation for 10 Knowledge, it averages all attributes that have at least 1 manually invested point. Core attributes (Strength, Fortitude, Agility, Intelligence, Willpower, Charisma) and Weapon attributes (Heavy, Medium, Light) can be reduced by at most 25 points. Attunement attributes (Flamecharm, Frostdraw, Thundercall, Galebreathe, Shadowcast, Ironsing, Bloodrend) have no reduction cap and may drop all the way down to 1. Attributes with 0 manually invested points are excluded from averaging.",
    keywords: ["shrine of order", "power 8", "25 point cap", "average", "oathless", "attunement", "redistribution", "knowledge"],
    updatedAt: "2026-12-20T00:00:00Z",
  },
  {
    id: "wiki-shrine-of-mastery",
    pageTitle: "Shrine of Mastery",
    section: "Stat Reallocation",
    category: "Shrines",
    url: "https://deepwoken.fandom.com/wiki/Shrine_of_Mastery",
    content:
      "Shrine of Mastery lets a player move up to 3 stat points out of invested attributes (up to -3 total reduction) and reinvest them elsewhere. However, you cannot drop an attribute below the requirement of any Talent, Oath, Weapon, or Mantra you unlocked post-shrine without invalidating its prerequisites. It is commonly used to trim 3 points off a post-shrine stat to hit a critical breakpoint like 80 Attunement or 50 Fortitude.",
    keywords: ["shrine of mastery", "-3", "reallocation", "breakpoint", "prerequisites"],
    updatedAt: "2026-12-20T00:00:00Z",
  },
  {
    id: "wiki-preshine-scaling",
    pageTitle: "Reinforced Armor",
    section: "Pre-Shrine Scaling Penalty",
    category: "Talents",
    url: "https://deepwoken.fandom.com/wiki/Reinforced_Armor",
    content:
      "Reinforced Armor (90 Fortitude, 30 Willpower, requires Bastion) reduces incoming armor penetration by up to 40%. Because it is a scaling talent, taking Reinforced Armor pre-shrine and allowing Fortitude to drop below 90 post-shrine incurs a steep effectiveness penalty. Competitive builders either keep 90 Fortitude post-shrine or opt for 50 Fortitude (Exoskeleton + To the Finish) instead.",
    keywords: ["reinforced armor", "bastion", "fortitude", "penetration", "pre-shrine", "nerfed", "scaling"],
    updatedAt: "2026-12-20T00:00:00Z",
  },
  {
    id: "wiki-shadowcast-pvp",
    pageTitle: "Shadowcast",
    section: "PvP Synergies & Ether Drain",
    category: "Attunements",
    url: "https://deepwoken.fandom.com/wiki/Shadowcast",
    content:
      "Shadowcast excels in PvP duels by draining enemy Ether on mantra hits, starving opponents of vents and defensive casts. Pairing 80 Shadowcast (for Level 5 Eclipse Kick, Shadow Eruption, and Rising Shadow) with Medium weapons such as Alloyed Katana or Hero Blade of Shadow, alongside Dark Rift (40 SDW), Ghost (40 AGL), and Tough Love (25 CHA), creates suffocating tempo and guard-break pressure.",
    keywords: ["shadowcast", "pvp", "eclipse kick", "dark rift", "ether drain", "medium", "crypt blade", "hero blade"],
    updatedAt: "2026-12-20T00:00:00Z",
  },
  {
    id: "wiki-frostdraw-diluvian",
    pageTitle: "Frostdraw",
    section: "Layer 2 & Diluvian Mechanism PvE",
    category: "Attunements",
    url: "https://deepwoken.fandom.com/wiki/Frostdraw",
    content:
      "Frostdraw is widely regarded as the strongest PvE attunement for Layer 2 (Chaser & Scion of Ethiron) and the Diluvian Mechanism. Warden's Blades (50 FRS) deals continuous passive damage to crowds, Crystallization (40 FRS) triggers chain AoE shatters, Saint Jay (50 FRS) amplifies frost damage, and Orbital Ice (60 FRS) adds damage reduction. Combining 80 Frostdraw with Gran Sudaruska or Evanspear Hand Axe, Dawnwalker (Blinding Dawn), and Sacred Field clears wave 50 reliably.",
    keywords: ["frostdraw", "layer 2", "diluvian", "pve", "warden's blades", "crystallization", "gran sudaruska", "dawnwalker", "evanspear"],
    updatedAt: "2026-12-20T00:00:00Z",
  },
  {
    id: "wiki-silentheart-oath",
    pageTitle: "Silentheart",
    section: "Requirements & Posture Playstyle",
    category: "Oaths",
    url: "https://deepwoken.fandom.com/wiki/Silentheart",
    content:
      "Silentheart requires Attunementless (0 investment in all attunements), at least 40 Strength, and 25 Agility (or Charisma). Silentheart disables all Mantras in exchange for Dread Stacks, innate mantra damage resistance, weapon-swapping combos, and high-posture Heavy weapon pressure with Railblade, Pale Briar, or Enforcer's Axe. Core talents include Showstopper (40 STR), Heavy Hands (40 HVY), Ardour Scream (40 WIL, 15 STR), and Exoskeleton + To the Finish (50 FTD).",
    keywords: ["silentheart", "attunementless", "heavy", "posture", "railblade", "pale briar", "dread stacks", "showstopper"],
    updatedAt: "2026-12-20T00:00:00Z",
  },
  {
    id: "wiki-mantra-levels",
    pageTitle: "Mantras",
    section: "Level 5 Breakpoint",
    category: "Mechanics",
    url: "https://deepwoken.fandom.com/wiki/Mantras",
    content:
      "Attunement Mantras scale from Level 1 to Level 5 via their respective trainers. Unlocking Level 5 Mantras requires 80 points in that attunement post-shrine (e.g., 80 Flamecharm, 80 Shadowcast, 80 Frostdraw). Stopping at 75 attunement leaves mantras stuck at Level 4, sacrificing ~20% damage and scaling.",
    keywords: ["level 5", "mantras", "80 attunement", "breakpoint", "trainer"],
    updatedAt: "2026-12-20T00:00:00Z",
  },
  {
    id: "wiki-flamecharm-azure",
    pageTitle: "Flamecharm",
    section: "Azure Flames & Twisted Puppets",
    category: "Attunements",
    url: "https://deepwoken.fandom.com/wiki/Flamecharm",
    content:
      "Flamecharm offers two primary endgame branches: Azure Flames (70 FLM, 40 WIL) which empowers burn ticks and Flame Within, or Twisted Puppets (40 FLM, 40 SDW) which spawns explosive black-flame puppets. Note that Lava Serpent (50 FLM) and Emperor Flame (50 FLM) are mutually exclusive paths.",
    keywords: ["flamecharm", "azure flames", "twisted puppets", "lava serpent", "emperor flame", "burn"],
    updatedAt: "2026-12-20T00:00:00Z",
  },
  {
    id: "wiki-charm-posture",
    pageTitle: "Charisma",
    section: "Charmcaster & Tough Love Core",
    category: "Attributes",
    url: "https://deepwoken.fandom.com/wiki/Attributes#Charisma",
    content:
      "Investing 25 Charisma unlocks Charismatic Cast and Tough Love, giving a reliable +10% damage increase and -10% incoming damage reduction whenever mantras land. Pushing to 55-60 Charisma unlocks Chaotic Charm, Dazing Finisher, and Manipulator (+20% crit burst), making Charisma one of the highest value pre-shrine or post-shrine investments in PvP.",
    keywords: ["charisma", "charismatic cast", "tough love", "chaotic charm", "manipulator", "dazing finisher"],
    updatedAt: "2026-12-20T00:00:00Z",
  },
  {
    id: "wiki-galebreathe-jetstriker",
    pageTitle: "Galebreathe",
    section: "Curved Blade of Winds & Specter Path",
    category: "Attunements",
    url: "https://deepwoken.fandom.com/wiki/Galebreathe",
    content:
      "Galebreathe pairs seamlessly with Jetstriker (50 AGL) and Curved Blade of Winds (25 MED, 75 GAL) to create blistering PvP speed and combo pressure. Specter Path: Haunted Gale (50 GAL) converts wind pushback into bonus phantom slashes while A World Without Song (75 GAL) amplifies suffocation punish windows.",
    keywords: ["galebreathe", "curved blade", "jetstriker", "specter path", "suffocate", "mobility"],
    updatedAt: "2026-12-20T00:00:00Z",
  },
  {
    id: "wiki-heretics-insanity",
    pageTitle: "Heretic's Sutra",
    section: "Lose Your Mind & Piercing Will Combo",
    category: "Talents",
    url: "https://deepwoken.fandom.com/wiki/Heretic%27s_Sutra",
    content:
      "Heretic's Sutra (80 Willpower) is frequently taken Pre-Shrine so characters can self-inflict insanity to activate Lose Your Mind (+15% damage) while dropping Willpower to 55 via Shrine of Order. However, Piercing Will (80 WIL) is a scaling talent whose PEN bonus decreases when Willpower drops post-shrine.",
    keywords: ["heretic's sutra", "lose your mind", "piercing will", "willpower", "insanity", "pre-shrine"],
    updatedAt: "2026-12-20T00:00:00Z",
  },
  {
    id: "wiki-power-budget",
    pageTitle: "Power",
    section: "330 Point Budget & Racial Bonuses",
    category: "Mechanics",
    url: "https://deepwoken.fandom.com/wiki/Power",
    content:
      "A Power 20 character has a strict budget of 330 manually investable attribute points (30 at character creation plus 15 per Power across 20 tiers). Innate Aspect/Race bonuses (+3 and +2 to two attributes) sit outside the 330-point budget and grant extra stat totals without consuming Power investment points. Every individual attribute is hard-capped at 100.",
    keywords: ["power 20", "330", "budget", "race", "aspect", "innate", "cap 100"],
    updatedAt: "2026-12-20T00:00:00Z",
  },
];
