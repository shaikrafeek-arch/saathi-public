import { createHash, randomBytes, timingSafeEqual } from "crypto";

export function generateRawApprovalToken(): string {
  return randomBytes(32).toString("hex");
}

export function sha256Hex(rawToken: string): string {
  return createHash("sha256").update(rawToken.trim(), "utf8").digest("hex");
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}
