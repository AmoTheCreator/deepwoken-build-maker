"use client";

import React, { createContext, useContext, useMemo, useState } from "react";
import {
  BuildInput,
  DEFAULT_TRAITS,
  GameDatabase,
  SolverResult,
  solveBuild,
} from "@deepwoken/shared";

export const INITIAL_BUILDER_STATE: BuildInput = {
  title: "Shadowcast Dawnwalker",
  focus: "PvP",
  raceId: "adret",
  originId: "lone-warrior",
  weaponId: "hero-blade-of-shadow",
  oathId: "dawnwalker",
  oathTakenPreShrine: false,
  attunements: ["SDW"],
  murmurId: "ardour",
  bellId: "run-it-back",
  enchantId: "grim",
  outfitId: "prophet-cloak",
  boonIds: ["steadfast", "autodidact"],
  flawIds: ["simple", "vegetarian"],
  traits: { ...DEFAULT_TRAITS },
  useShrineOfOrder: true,
  preShrineInvested: { STR: 40, AGL: 40, WIL: 32, CHA: 23, SDW: 1 },
  postShrineInvested: { FTD: 50, SDW: 52 },
  shrineOfMasteryAdjustments: {},
  preShrineTalentIds: [
    "showstopper",
    "unwavering-resolve",
    "ghost",
    "speed-demon",
    "spine-cutter",
    "charismatic-cast",
    "tough-love",
    "neuroplasticity",
  ],
  postShrineTalentIds: [
    "exoskeleton",
    "to-the-finish",
    "dark-rift",
    "shadow-vortex-mastery",
    "dawnwalker-radiant-aura",
  ],
  mantraIds: [
    "eclipse-kick",
    "shadow-vortex",
    "rising-shadow",
    "shadow-eruption",
    "shadow-wisp",
    "radiant-kick",
  ],
};

export const BLANK_BUILDER_STATE: BuildInput = {
  title: "New Deepwoken Build",
  focus: "PvP",
  raceId: "vesperian",
  originId: "lone-warrior",
  weaponId: "alloyed-katana",
  oathId: "oathless",
  oathTakenPreShrine: false,
  attunements: [],
  murmurId: "ardour",
  bellId: "run-it-back",
  enchantId: "grim",
  outfitId: "black-diver",
  boonIds: ["steadfast", "autodidact"],
  flawIds: ["simple", "vegetarian"],
  traits: { vitality: 6, erudition: 2, proficiency: 2, songchant: 2 },
  useShrineOfOrder: false,
  preShrineInvested: {},
  postShrineInvested: {},
  shrineOfMasteryAdjustments: {},
  preShrineTalentIds: [],
  postShrineTalentIds: [],
  mantraIds: [],
};

interface BuilderSessionContextValue {
  db: GameDatabase;
  build: BuildInput;
  setBuild: React.Dispatch<React.SetStateAction<BuildInput>>;
  solver: SolverResult;
  resetBuild: () => void;
  shareOpen: boolean;
  setShareOpen: (v: boolean) => void;
  importOpen: boolean;
  setImportOpen: (v: boolean) => void;
}

const BuilderSessionContext = createContext<BuilderSessionContextValue | null>(null);

export function BuilderSessionProvider({
  db,
  children,
}: {
  db: GameDatabase;
  children: React.ReactNode;
}) {
  const [build, setBuild] = useState<BuildInput>(INITIAL_BUILDER_STATE);
  const [shareOpen, setShareOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const solver = useMemo(() => solveBuild(build, db), [build, db]);

  const resetBuild = () => {
    setBuild({ ...BLANK_BUILDER_STATE });
  };

  return (
    <BuilderSessionContext.Provider
      value={{
        db,
        build,
        setBuild,
        solver,
        resetBuild,
        shareOpen,
        setShareOpen,
        importOpen,
        setImportOpen,
      }}
    >
      {children}
    </BuilderSessionContext.Provider>
  );
}

export function useBuilderSession() {
  const ctx = useContext(BuilderSessionContext);
  if (!ctx) throw new Error("useBuilderSession must be used inside BuilderSessionProvider");
  return ctx;
}
