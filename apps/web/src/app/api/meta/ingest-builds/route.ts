import { NextRequest, NextResponse } from "next/server";
import { BuildInput, ingestBuildsPayloadSchema } from "@deepwoken/shared";
import {
  PATCH_SIGNATURE_HEADER,
  PATCH_TIMESTAMP_HEADER,
  verifyPatchSignature,
} from "@deepwoken/shared/hmac";
import { ingestCandidateBuilds } from "@/lib/meta/store";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get(PATCH_SIGNATURE_HEADER);
  const timestamp = req.headers.get(PATCH_TIMESTAMP_HEADER);
  const secret = process.env.ADMIN_SYNC_SECRET || "deepwoken-local-dev-secret-change-me";

  const verification = verifyPatchSignature(rawBody, signature, timestamp, secret);
  if (!verification.valid) {
    return NextResponse.json(
      { error: "Unauthorized build ingestion request", reason: verification.reason },
      { status: 401 }
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const validated = ingestBuildsPayloadSchema.safeParse(parsedJson);
  if (!validated.success) {
    return NextResponse.json(
      { error: "Schema validation failed", details: validated.error.flatten() },
      { status: 400 }
    );
  }

  const result = await ingestCandidateBuilds(
    validated.data.items.map((item) => ({
      ...item,
      buildInput: item.buildInput as BuildInput | undefined,
    }))
  );

  return NextResponse.json({
    ok: true,
    submittedBy: validated.data.submittedBy,
    added: result.added,
    duplicates: result.duplicates,
    rejected: result.rejected,
    addedIds: result.addedIds,
    rejectedReasons: result.rejectedReasons,
    active30DayBuilds: result.intelligence.active30DayBuilds,
  });
}
