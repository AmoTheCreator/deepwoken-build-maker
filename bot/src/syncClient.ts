import { ApplyPatchPayload, PatchProposal } from "@deepwoken/shared";
import {
  PATCH_SIGNATURE_HEADER,
  PATCH_TIMESTAMP_HEADER,
  signPatchPayload,
} from "@deepwoken/shared/hmac";

export interface SyncResult {
  ok: boolean;
  status: number;
  data?: unknown;
  error?: string;
}

/**
 * Sends an HMAC-SHA256 signed patch payload to the Next.js /api/admin/apply-patch endpoint.
 */
export async function syncApprovedPatch(options: {
  proposal: PatchProposal;
  mode: "all" | "meta_only";
  approvedBy: string;
  webApiUrl?: string;
  secret?: string;
}): Promise<SyncResult> {
  const webApiUrl = (options.webApiUrl || process.env.WEB_API_URL || "http://localhost:3000").replace(/\/$/, "");
  const secret = options.secret || process.env.ADMIN_SYNC_SECRET || "deepwoken-local-dev-secret-change-me";

  const payload: ApplyPatchPayload = {
    proposalId: options.proposal.id,
    version: options.proposal.version,
    mode: options.mode,
    approvedBy: options.approvedBy,
    source: options.proposal.source,
    summary: options.proposal.summary,
    dbPatches: options.mode === "all" ? options.proposal.dbPatches : [],
    metaUpdates: options.proposal.metaUpdates,
  };

  const rawBody = JSON.stringify(payload);
  const { timestamp, signature } = signPatchPayload(rawBody, secret);

  const res = await fetch(`${webApiUrl}/api/admin/apply-patch`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      [PATCH_SIGNATURE_HEADER]: signature,
      [PATCH_TIMESTAMP_HEADER]: timestamp,
    },
    body: rawBody,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      data,
      error: (data as { error?: string }).error || `HTTP ${res.status}`,
    };
  }

  return { ok: true, status: res.status, data };
}
