import { AiBuilderClient } from "@/components/AiBuilderClient";
import { runBuildAgent } from "@/lib/ai/buildAgent";
import { getAiConfig } from "@/lib/ai/provider";
import { getGameDb, getMetaStandards } from "@/lib/deepwoken/db";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const db = getGameDb();
  const meta = getMetaStandards();
  const ai = getAiConfig();

  // Pre-generate a 100% mathematically verified showcase build on server render so the page is immediately rich
  const initialResult = await runBuildAgent({
    prompt: "PvP Shadowcast Medium build for Chime 1v1s with high ether drain, Ghost, and Level 5 Shadowcast mantras",
    constraints: {
      focus: "PvP",
      lockedWeaponClass: "Medium",
      lockedPrimaryAttunement: "SDW",
    },
  });

  return (
    <AiBuilderClient
      db={db}
      meta={meta}
      aiMode={{ provider: ai.provider, model: ai.model, isMock: ai.isMock }}
      initialResult={initialResult}
    />
  );
}
