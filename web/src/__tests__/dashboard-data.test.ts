import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isExpiringWithin6Months,
  isServiceRoleConfigured,
  isSupabaseConfigured,
  maskPhoneNumber,
  maskRecipientLabel,
} from "@/lib/supabase/config";
import type { CaregiverSession } from "@/lib/supabase/auth";
import { loadDashboardData } from "@/lib/supabase/dashboard-data";
import { sanitizeNextPath } from "@/lib/supabase/safe-redirect";
import {
  createMockAuthServerClient,
  createMockServiceClient,
  resetPreviewGlobals,
  setLiveTestEnv,
  setPreviewTestEnv,
  type RecordedQuery,
} from "./helpers/mock-supabase";

const serverMocks = vi.hoisted(() => ({
  createSupabaseServerClient: vi.fn(),
  createSupabaseServiceClient: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: serverMocks.createSupabaseServerClient,
  createSupabaseServiceClient: serverMocks.createSupabaseServiceClient,
}));

const ORIGINAL_ENV = { ...process.env };

const FAMILY_A_ID = "11111111-1111-4111-8111-111111111111";
const IMRAN_MEMBER_ID = "22222222-2222-4222-8222-222222222222";
const AMMI_MEMBER_ID = "33333333-3333-4333-8333-333333333333";

const IMRAN_SESSION: CaregiverSession = {
  mode: "live",
  familyId: FAMILY_A_ID,
  memberId: IMRAN_MEMBER_ID,
  canonicalName: "Imran",
  role: "admin",
  email: "imran@example.test",
  userId: "auth-user-imran",
};

function isoDaysFromNow(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

describe("config helpers", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  describe("maskPhoneNumber", () => {
    it("masks E.164 phone numbers to last 4 digits", () => {
      expect(maskPhoneNumber("+910000000001")).toBe("•••• 0001");
      expect(maskPhoneNumber("+810000004321")).toBe("•••• 4321");
      expect(maskPhoneNumber("+91 90000-07890")).toBe("•••• 7890");
    });

    it("returns bullet placeholder when fewer than 4 digits or empty", () => {
      expect(maskPhoneNumber(null)).toBe("••••");
      expect(maskPhoneNumber(undefined)).toBe("••••");
      expect(maskPhoneNumber("")).toBe("••••");
      expect(maskPhoneNumber("123")).toBe("••••");
    });
  });

  describe("maskRecipientLabel", () => {
    it("masks digit-only or formatted E.164 phone numbers with 7+ digits", () => {
      expect(maskRecipientLabel("+910000004321")).toBe("•••• 4321");
      expect(maskRecipientLabel("+81 90-0000-1234")).toBe("•••• 1234");
      expect(maskRecipientLabel("+91 (984) 801-2345")).toBe("•••• 2345");
    });

    it("preserves clinic names and short non-phone labels", () => {
      expect(maskRecipientLabel("Lakya Hospital Desk")).toBe("Lakya Hospital Desk");
      expect(maskRecipientLabel("Apollo Clinic Ward 2")).toBe("Apollo Clinic Ward 2");
      expect(maskRecipientLabel("Ward 12")).toBe("Ward 12");
      expect(maskRecipientLabel("123456")).toBe("123456");
    });

    it("falls back when empty or nullish", () => {
      expect(maskRecipientLabel("")).toBe("Clinic / Hospital");
      expect(maskRecipientLabel("   ")).toBe("Clinic / Hospital");
      expect(maskRecipientLabel(null)).toBe("Clinic / Hospital");
      expect(maskRecipientLabel(undefined, "Custom Clinic")).toBe("Custom Clinic");
    });
  });

  describe("sanitizeNextPath", () => {
    it("preserves safe relative paths including query strings and hashes", () => {
      expect(sanitizeNextPath("/")).toBe("/");
      expect(sanitizeNextPath("/vault/approve/tok-123")).toBe("/vault/approve/tok-123");
      expect(sanitizeNextPath("/?tab=vault")).toBe("/?tab=vault");
      expect(sanitizeNextPath("/vault/approve/tok-123?from=email#confirm")).toBe(
        "/vault/approve/tok-123?from=email#confirm"
      );
    });

    it("rejects empty, external, protocol-relative, backslash, encoded-slash, control-char, and dot-segment open redirects", () => {
      const unsafeInputs = [
        null,
        undefined,
        "",
        "   ",
        "https://evil.com",
        "http://evil.com/path",
        "evil.com",
        "//evil.com",
        "///evil.com",
        "/\\evil.com",
        "\\evil.com",
        "/\t/evil.com",
        "/\n/evil.com",
        "/\r/evil.com",
        "/\u0000/evil.com",
        "/\u007f/evil.com",
        "/%2f/evil.com",
        "/%2Fevil.com",
        "/%5cevil.com",
        "/%5C/evil.com",
        "/..//evil.com",
        "/.//evil.com",
        "javascript:alert(1)",
      ];

      for (const input of unsafeInputs) {
        expect(sanitizeNextPath(input)).toBe("/");
      }
    });
  });

  describe("isExpiringWithin6Months", () => {
    it("returns false for null, undefined, empty, or invalid dates", () => {
      expect(isExpiringWithin6Months(null)).toBe(false);
      expect(isExpiringWithin6Months(undefined)).toBe(false);
      expect(isExpiringWithin6Months("")).toBe(false);
      expect(isExpiringWithin6Months("not-a-date")).toBe(false);
    });

    it("returns true for dates already expired or within 183 days", () => {
      expect(isExpiringWithin6Months(isoDaysFromNow(-10))).toBe(true);
      expect(isExpiringWithin6Months(isoDaysFromNow(30))).toBe(true);
      expect(isExpiringWithin6Months(isoDaysFromNow(180))).toBe(true);
    });

    it("returns false for dates more than 6 months in the future", () => {
      expect(isExpiringWithin6Months(isoDaysFromNow(240))).toBe(false);
      expect(isExpiringWithin6Months(isoDaysFromNow(730))).toBe(false);
    });
  });

  describe("environment detection", () => {
    it("returns false when env vars are missing or placeholders", () => {
      setPreviewTestEnv();
      expect(isSupabaseConfigured()).toBe(false);
      expect(isServiceRoleConfigured()).toBe(false);

      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://your-saathi-mumbai-project.supabase.co";
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "your_supabase_publishable_key";
      process.env.SUPABASE_SERVICE_ROLE_KEY = "your_supabase_service_role_key";
      expect(isSupabaseConfigured()).toBe(false);
      expect(isServiceRoleConfigured()).toBe(false);
    });

    it("returns true when non-placeholder Supabase URL, anon, and service role keys are set", () => {
      setLiveTestEnv();
      expect(isSupabaseConfigured()).toBe(true);
      expect(isServiceRoleConfigured()).toBe(true);
    });
  });
});

describe("loadDashboardData", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    resetPreviewGlobals();
    serverMocks.createSupabaseServerClient.mockReset();
    serverMocks.createSupabaseServiceClient.mockReset();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("returns preview store when Supabase or service role is not configured", async () => {
    setPreviewTestEnv();

    const payload = await loadDashboardData();
    expect(payload.mode).toBe("preview");
    expect(payload.supabaseConfigured).toBe(false);
    expect(payload.serviceRoleConfigured).toBe(false);
    expect(payload.family.name).toBe("Shaik Family");
    expect(payload.members.length).toBeGreaterThanOrEqual(5);
    for (const m of payload.members) {
      expect(m.masked_phone).toMatch(/^••••/);
      expect("phone_e164" in m).toBe(false);
    }
    expect(serverMocks.createSupabaseServiceClient).not.toHaveBeenCalled();
  });

  it("returns preview store when anon key is set but service role key is missing", async () => {
    setLiveTestEnv();
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    const payload = await loadDashboardData();
    expect(payload.mode).toBe("preview");
    expect(payload.serviceRoleConfigured).toBe(false);
  });

  it("scopes all live queries strictly to session.familyId and masks member phones", async () => {
    setLiveTestEnv();
    const soonDate = isoDaysFromNow(45);
    const farDate = isoDaysFromNow(400);

    const mockService = createMockServiceClient({
      tables: {
        families: () => ({
          data: [
            {
              id: FAMILY_A_ID,
              name: "Shaik Family",
              family_timezone: "Asia/Kolkata",
              admin_timezone: "Asia/Tokyo",
              kill_switch_active: false,
              created_at: "2026-12-01T09:00:00.000Z",
            },
          ],
          error: null,
        }),
        family_members: () => ({
          data: [
            {
              id: IMRAN_MEMBER_ID,
              family_id: FAMILY_A_ID,
              canonical_name: "Imran",
              role: "admin",
              phone_e164: "+810000000001",
              timezone: "Asia/Tokyo",
              preferred_language: "english",
              phonetic_aliases: ["imran"],
              opted_out: false,
              pause_until: null,
            },
            {
              id: AMMI_MEMBER_ID,
              family_id: FAMILY_A_ID,
              canonical_name: "Ammi",
              role: "parent",
              phone_e164: "+910000000005",
              timezone: "Asia/Kolkata",
              preferred_language: "dakhini",
              phonetic_aliases: ["ammi"],
              opted_out: false,
              pause_until: null,
            },
          ],
          error: null,
        }),
        calendar_items: () => ({ data: [], error: null }),
        medical_visits: () => ({ data: [], error: null }),
        vault_documents: () => ({
          data: [
            {
              id: "doc-expiring",
              family_id: FAMILY_A_ID,
              owner_member_id: AMMI_MEMBER_ID,
              doc_type: "insurance_op_card",
              is_masked: true,
              storage_path: `${FAMILY_A_ID}/${AMMI_MEMBER_ID}/card.pdf`,
              expiry_date: soonDate,
              is_demo: false,
              created_at: "2026-12-01T10:00:00.000Z",
            },
            {
              id: "doc-valid",
              family_id: FAMILY_A_ID,
              owner_member_id: AMMI_MEMBER_ID,
              doc_type: "passport",
              is_masked: true,
              storage_path: `${FAMILY_A_ID}/${AMMI_MEMBER_ID}/passport.pdf`,
              expiry_date: farDate,
              is_demo: false,
              created_at: "2026-12-01T10:05:00.000Z",
            },
          ],
          error: null,
        }),
        vault_approval_tokens: () => ({
          data: [
            {
              id: "tok-phone",
              document_id: "doc-expiring",
              recipient_phone_e164: "+910000004321",
              status: "pending",
              expires_at: new Date(Date.now() + 600_000).toISOString(),
              created_at: "2026-12-01T10:10:00.000Z",
            },
            {
              id: "tok-clinic",
              document_id: "doc-valid",
              recipient_phone_e164: "Apollo Clinic Ward 2",
              status: "pending",
              expires_at: new Date(Date.now() + 600_000).toISOString(),
              created_at: "2026-12-01T10:15:00.000Z",
            },
          ],
          error: null,
        }),
        audit_log: () => ({ data: [], error: null }),
      },
    });
    serverMocks.createSupabaseServiceClient.mockReturnValue(mockService);

    const payload = await loadDashboardData(IMRAN_SESSION);

    expect(payload.mode).toBe("live");
    expect(payload.unseeded).toBeFalsy();
    expect(payload.family.id).toBe(FAMILY_A_ID);
    expect(payload.currentCaregiver?.canonicalName).toBe("Imran");

    // Verify phone_e164 is masked and never leaked
    expect(payload.members).toHaveLength(2);
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain("+810000000001");
    expect(serialized).not.toContain("+910000000005");
    expect(serialized).not.toContain("+910000004321");
    expect(payload.members[0].masked_phone).toBe("•••• 0001");
    expect(payload.members[1].masked_phone).toBe("•••• 0005");

    // Verify pending vault token recipient_phone_e164 masks E.164 numbers while preserving clinic labels
    const phoneToken = payload.pendingVaultTokens.find((t) => t.id === "tok-phone");
    const clinicToken = payload.pendingVaultTokens.find((t) => t.id === "tok-clinic");
    expect(phoneToken?.recipient_label).toBe("•••• 4321");
    expect(clinicToken?.recipient_label).toBe("Apollo Clinic Ward 2");

    // Verify 6-month expiry computation
    const expiringDoc = payload.vaultDocuments.find((d) => d.id === "doc-expiring");
    const validDoc = payload.vaultDocuments.find((d) => d.id === "doc-valid");
    expect(expiringDoc?.expiring_within_6m).toBe(true);
    expect(validDoc?.expiring_within_6m).toBe(false);

    // Verify every table query was scoped to session.familyId
    const hasFilter = (q: RecordedQuery, col: string, val: string) =>
      q.filters.some((f) => f.method === "eq" && f.column === col && f.value === val);

    const familyQuery = mockService.queries.find((q) => q.table === "families");
    expect(familyQuery).toBeDefined();
    expect(hasFilter(familyQuery!, "id", FAMILY_A_ID)).toBe(true);

    for (const tableName of [
      "family_members",
      "calendar_items",
      "medical_visits",
      "vault_documents",
      "vault_approval_tokens",
      "audit_log",
    ]) {
      const q = mockService.queries.find((entry) => entry.table === tableName);
      expect(q).toBeDefined();
      expect(hasFilter(q!, "family_id", FAMILY_A_ID)).toBe(true);
    }
  });

  it("returns unseeded live state (not preview IDs) when live families table is empty", async () => {
    setLiveTestEnv();

    const mockService = createMockServiceClient({
      tables: {
        families: () => ({ data: [], error: null }),
      },
    });
    serverMocks.createSupabaseServiceClient.mockReturnValue(mockService);

    const payload = await loadDashboardData(IMRAN_SESSION);

    expect(payload.mode).toBe("live");
    expect(payload.unseeded).toBe(true);
    expect(payload.members).toEqual([]);
    expect(payload.calendarItems).toEqual([]);
    expect(payload.medicalVisits).toEqual([]);
    expect(payload.vaultDocuments).toEqual([]);
    expect(payload.pendingVaultTokens).toEqual([]);
    expect(payload.auditLog).toEqual([]);
    // Must never fall back to preview demo IDs
    expect(JSON.stringify(payload)).not.toContain("m-ammi");
    expect(JSON.stringify(payload)).not.toContain("v-101");
    expect(JSON.stringify(payload)).not.toContain("d-301");
  });

  it("rejects unauthenticated call when live mode is configured and no session is passed", async () => {
    setLiveTestEnv();
    serverMocks.createSupabaseServerClient.mockResolvedValue(createMockAuthServerClient(null));
    serverMocks.createSupabaseServiceClient.mockReturnValue(createMockServiceClient());

    await expect(loadDashboardData()).rejects.toThrow();
  });
});
