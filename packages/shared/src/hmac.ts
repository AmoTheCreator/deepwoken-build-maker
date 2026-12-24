import { createHmac, timingSafeEqual } from "node:crypto";

export const PATCH_SIGNATURE_HEADER = "x-deepwoken-signature";
export const PATCH_TIMESTAMP_HEADER = "x-deepwoken-timestamp";

/**
 * Computes an HMAC-SHA256 hex digest over `${timestamp}.${rawBody}` using the shared secret.
 */
export function signPatchPayload(rawBody: string, secret: string, timestamp?: string): {
  timestamp: string;
  signature: string;
} {
  const ts = timestamp ?? String(Math.floor(Date.now() / 1000));
  const hmac = createHmac("sha256", secret);
  hmac.update(`${ts}.${rawBody}`);
  return {
    timestamp: ts,
    signature: `sha256=${hmac.digest("hex")}`,
  };
}

/**
 * Verifies an incoming HMAC-SHA256 signature with constant-time comparison and replay window check.
 */
export function verifyPatchSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  timestampHeader: string | null | undefined,
  secret: string,
  maxSkewSeconds = 300
): { valid: boolean; reason?: string } {
  if (!secret) {
    return { valid: false, reason: "ADMIN_SYNC_SECRET is not configured on the server." };
  }
  if (!signatureHeader || !timestampHeader) {
    return { valid: false, reason: "Missing HMAC signature or timestamp headers." };
  }

  const parsedTs = Number(timestampHeader);
  if (!Number.isFinite(parsedTs)) {
    return { valid: false, reason: "Invalid timestamp header." };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - parsedTs) > maxSkewSeconds) {
    return { valid: false, reason: "Signature timestamp outside allowed replay window." };
  }

  const expected = signPatchPayload(rawBody, secret, timestampHeader).signature;
  const sigBuf = Buffer.from(signatureHeader, "utf8");
  const expBuf = Buffer.from(expected, "utf8");

  if (sigBuf.length !== expBuf.length) {
    return { valid: false, reason: "Signature mismatch." };
  }

  const matches = timingSafeEqual(sigBuf, expBuf);
  return matches ? { valid: true } : { valid: false, reason: "Signature mismatch." };
}
