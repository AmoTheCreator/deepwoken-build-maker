import { MetaLogClient } from "@/components/MetaLogClient";
import { getMetaStandards, getPatchHistory } from "@/lib/deepwoken/db";

export const dynamic = "force-dynamic";

export default function MetaPage() {
  const meta = getMetaStandards();
  const history = getPatchHistory();

  return <MetaLogClient initialMeta={meta} initialHistory={history} />;
}
