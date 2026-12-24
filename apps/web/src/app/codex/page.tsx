import { CodexClient } from "@/components/CodexClient";
import { getGameDb } from "@/lib/deepwoken/db";
import { getWikiIndex } from "@/lib/wiki";

export const dynamic = "force-dynamic";

export default function CodexPage() {
  const db = getGameDb();
  const wikiChunks = getWikiIndex();

  return <CodexClient db={db} initialWikiChunks={wikiChunks} />;
}
