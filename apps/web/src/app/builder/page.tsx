import { Suspense } from "react";
import { CustomBuilderClient } from "@/components/CustomBuilderClient";
import { getGameDb, getMetaStandards } from "@/lib/deepwoken/db";

export const dynamic = "force-dynamic";

export default function BuilderPage() {
  const db = getGameDb();
  const meta = getMetaStandards();

  return (
    <Suspense
      fallback={
        <div className="dw-panel p-8 text-center font-serif-dw text-sm text-[#c8ab6e]">
          Loading Custom Build Designer...
        </div>
      }
    >
      <CustomBuilderClient db={db} metaVersion={meta.version} />
    </Suspense>
  );
}
