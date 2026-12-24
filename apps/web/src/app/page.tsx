import { Suspense } from "react";
import { DeepwokenBuilderClient } from "@/components/DeepwokenBuilderClient";
import { getMetaIntelligence } from "@/lib/meta/store";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const intelligence = getMetaIntelligence();

  return (
    <Suspense
      fallback={
        <div className="dw-box p-6 text-center font-serif-dw text-xs text-[#c4b282]">
          Loading Deepwoken Builder...
        </div>
      }
    >
      <DeepwokenBuilderClient intelligence={intelligence} />
    </Suspense>
  );
}
