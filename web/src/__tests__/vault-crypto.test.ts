import { createHash } from "crypto";
import { describe, expect, it } from "vitest";
import { generateRawApprovalToken, sha256Hex } from "@/lib/supabase/vault-crypto";

describe("vault-crypto", () => {
  describe("generateRawApprovalToken", () => {
    it("returns a non-empty URL-safe token with sufficient entropy length", () => {
      const token = generateRawApprovalToken();
      expect(typeof token).toBe("string");
      expect(token.length).toBeGreaterThanOrEqual(32);
      // URL-safe character set (no +, /, =, whitespace, or percent-encoding needed)
      expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(encodeURIComponent(token)).toBe(token);
    });

    it("generates unique tokens across repeated invocations", () => {
      const tokens = Array.from({ length: 100 }, () => generateRawApprovalToken());
      expect(new Set(tokens).size).toBe(100);
    });
  });

  describe("sha256Hex", () => {
    it("computes deterministic 64-char lowercase SHA-256 hex matching Node crypto", () => {
      const input = "saathi-approval-token-sample-123";
      const expected = createHash("sha256").update(input, "utf8").digest("hex");

      const first = sha256Hex(input);
      const second = sha256Hex(input);

      expect(first).toBe(expected);
      expect(second).toBe(expected);
      expect(first).toMatch(/^[0-9a-f]{64}$/);
    });

    it("trims surrounding whitespace before hashing", () => {
      const raw = "  sample-token-with-whitespace \n";
      const expected = createHash("sha256").update("sample-token-with-whitespace", "utf8").digest("hex");

      expect(sha256Hex(raw)).toBe(expected);
    });

    it("produces distinct digests for distinct inputs", () => {
      expect(sha256Hex("token-a")).not.toBe(sha256Hex("token-b"));
    });
  });
});
