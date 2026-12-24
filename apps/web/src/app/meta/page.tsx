import { MetaConsoleClient } from "@/components/MetaConsoleClient";
import { getGameDb, getMetaStandards, getPatchHistory } from "@/lib/deepwoken/db";
import {
  getMetaIntelligence,
  getMetaSourcesConfig,
  getVerifiedBuilds,
} from "@/lib/meta/store";

export const dynamic = "force-dynamic";

export default function MetaPage() {
  const db = getGameDb();
  const builds = getVerifiedBuilds();
  const intelligence = getMetaIntelligence();
  const sourcesConfig = getMetaSourcesConfig();
  const meta = getMetaStandards();
  const history = getPatchHistory();

  return (
    <MetaConsoleClient
      db={db}
      initialBuilds={builds}
      initialIntelligence={intelligence}
      sourcesConfig={sourcesConfig}
      initialMeta={meta}
      initialHistory={history}
    />
  );
}
