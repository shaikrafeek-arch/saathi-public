import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { buildVisitPrepBriefs } from "@/lib/visitloop-prep";
import {
  getPreviewParentTokenHash,
  getPreviewStore,
  setPreviewParentTokenHash,
} from "@/lib/supabase/demo-data";
import type { CalendarItemView, MedicalVisitView } from "@/lib/supabase/types";
import { sha256Hex } from "@/lib/supabase/vault-crypto";
import { POST as rotateParentTokenPost } from "@/app/api/parent/token/route";
import { GET as parentGet } from "@/app/api/parent/route";
import {
  applyQueryFilters,
  createMockAuthServerClient,
  createMockServiceClient,
  resetPreviewGlobals,
  setLiveTestEnv,
  setPreviewTestEnv,
  type MockAuthUser,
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
const FAMILY_ID = "11111111-1111-4111-8111-111111111111";
const IMRAN_MEMBER_ID = "22222222-2222-4222-8222-222222222222";
const BABA_MEMBER_ID = "44444444-4444-4444-8444-444444444444";

const IMRAN_USER: MockAuthUser = {
  id: "auth-imran",
  email: "imran@example.test",
  app_metadata: {
    family_id: FAMILY_ID,
    member_id: IMRAN_MEMBER_ID,
    role: "admin",
    canonical_name: "Imran",
  },
};

const IMRAN_MEMBER_ROW = {
  id: IMRAN_MEMBER_ID,
  family_id: FAMILY_ID,
  canonical_name: "Imran",
  role: "admin",
  phone_e164: "+810000000001",
};

describe("Stage 2: VisitLoop T-24h Prep Brief + Parent PWA APIs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetPreviewGlobals();
    setPreviewParentTokenHash(null);
    process.env = { ...ORIGINAL_ENV };
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  it("buildVisitPrepBriefs generates T-24h prep brief from verified medical notes and hides caregivers_only", () => {
    const now = new Date("2026-12-06T03:00:00.000Z"); // 2026-12-06 08:30 IST
    const calendarItems: CalendarItemView[] = [
      {
        id: "cal-1",
        family_id: FAMILY_ID,
        subject_member_id: BABA_MEMBER_ID,
        subject_name: "Baba",
        intent_type: "medical_followup",
        event_type: "appointment",
        title: "Cardiology Follow-up",
        host_or_doctor: "Dr. Rao",
        venue: "Lakya Hospital",
        city: "Demo City",
        event_date: "2026-12-07",
        event_time: "10:30",
        date_certainty: "booked_slot",
        visibility: "family",
        status: "confirmed",
        confidence: 0.95,
        created_at: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "cal-secret",
        family_id: FAMILY_ID,
        subject_member_id: BABA_MEMBER_ID,
        subject_name: "Baba",
        intent_type: "medical_followup",
        event_type: "appointment",
        title: "Surprise Caregiver Consult",
        host_or_doctor: null,
        venue: null,
        city: null,
        event_date: "2026-12-07",
        event_time: null,
        date_certainty: "booked_slot",
        visibility: "caregivers_only",
        status: "confirmed",
        confidence: 0.95,
        created_at: "2026-12-01T00:00:00.000Z",
      },
    ];

    const medicalVisits: MedicalVisitView[] = [
      {
        id: "vis-verified",
        family_id: FAMILY_ID,
        patient_member_id: BABA_MEMBER_ID,
        patient_name: "Baba",
        visit_date: "2026-11-02",
        doctor_name: "Dr. Rao",
        hospital_name: "Lakya Hospital",
        prescriptions_verbatim: ["Amlodipine 5mg OD"],
        lab_values_verbatim: ["BP 134/84 mmHg"],
        diff_summary: {
          visit_2_summary: "BP mildly elevated; review in 1 month",
          follow_up_window: "Dec 2026",
        },
        dakhini_recap_script: "Baba ka BP slightly high tha.",
        verification_status: "verified",
        verified_by_member_id: IMRAN_MEMBER_ID,
        verified_at: "2026-11-02T12:00:00.000Z",
        created_at: "2026-11-02T11:00:00.000Z",
      },
      {
        id: "vis-pending",
        family_id: FAMILY_ID,
        patient_member_id: BABA_MEMBER_ID,
        patient_name: "Baba",
        visit_date: "2026-12-05",
        doctor_name: "Pending Clinic",
        hospital_name: null,
        prescriptions_verbatim: ["Unverified note"],
        lab_values_verbatim: [],
        diff_summary: { visit_2_summary: "Should NOT appear until verified" },
        dakhini_recap_script: null,
        verification_status: "pending_caregiver",
        verified_by_member_id: null,
        verified_at: null,
        created_at: "2026-12-05T11:00:00.000Z",
      },
    ];

    const briefs = buildVisitPrepBriefs(calendarItems, medicalVisits, {
      now,
      timeZone: "Asia/Kolkata",
      includeCaregiversOnly: false,
      includeUnverified: false,
    });

    expect(briefs).toHaveLength(1);
    expect(briefs[0].calendarItemId).toBe("cal-1");
    expect(briefs[0].daysUntil).toBe(1);
    expect(briefs[0].priorVisitId).toBe("vis-verified");
    expect(briefs[0].priorSummary).toBe("BP mildly elevated; review in 1 month");
    expect(briefs[0].whatsappBriefText).toContain("VisitLoop Prep Brief");
    expect(briefs[0].whatsappBriefText).not.toContain("Should NOT appear");
  });

  it("rotates parent token in preview mode and enforces token validation + Surprise/Vault/Unverified filtering", async () => {
    setPreviewTestEnv();
    const store = getPreviewStore();
    store.medicalVisits.push({
      id: "vis-unverified-extra",
      family_id: FAMILY_ID,
      patient_member_id: "m-baba",
      patient_name: "Baba",
      visit_date: "2026-12-05",
      doctor_name: "Hidden Pending Doc",
      hospital_name: null,
      prescriptions_verbatim: [],
      lab_values_verbatim: [],
      diff_summary: null,
      dakhini_recap_script: "Pending review should never leak to parent view.",
      verification_status: "pending_caregiver",
      verified_by_member_id: null,
      verified_at: null,
      created_at: "2026-12-05T12:00:00.000Z",
    });

    // Missing token returns 401
    const noTokenRes = await parentGet(new NextRequest("http://localhost:3000/api/parent"));
    expect(noTokenRes.status).toBe(401);

    // Generate token
    const rotateRes = await rotateParentTokenPost(
      new NextRequest("http://localhost:3000/api/parent/token", { method: "POST" })
    );
    expect(rotateRes.status).toBe(200);
    const rotateBody = (await rotateRes.json()) as { ok: boolean; token: string; parentUrl: string };
    expect(rotateBody.ok).toBe(true);
    expect(rotateBody.parentUrl).toContain(`/parent?t=${rotateBody.token}`);
    expect(getPreviewParentTokenHash()).toBe(sha256Hex(rotateBody.token));

    // Fetch parent payload with valid token
    const parentRes = await parentGet(
      new NextRequest(`http://localhost:3000/api/parent?t=${rotateBody.token}`)
    );
    expect(parentRes.status).toBe(200);
    const parentJson = (await parentRes.json()) as {
      familyName: string;
      upcomingEvents: CalendarItemView[];
      verifiedVisits: MedicalVisitView[];
    };
    const serialized = JSON.stringify(parentJson);
    expect(parentJson.familyName).toBe("Shaik Family");
    expect(parentJson.upcomingEvents.some((e) => e.visibility === "caregivers_only")).toBe(false);
    expect(serialized).not.toContain("Wedding Anniversary Dinner Plan");
    expect(serialized).not.toContain("masked_aadhaar");
    expect(serialized).not.toContain("Pending review should never leak");
    expect(serialized).not.toContain("phone_e164");

    // Rotating a second time revokes the old token
    const rotateRes2 = await rotateParentTokenPost(
      new NextRequest("http://localhost:3000/api/parent/token", { method: "POST" })
    );
    const rotateBody2 = (await rotateRes2.json()) as { token: string };
    const staleRes = await parentGet(
      new NextRequest(`http://localhost:3000/api/parent?t=${rotateBody.token}`)
    );
    expect(staleRes.status).toBe(401);

    const freshRes = await parentGet(
      new NextRequest(`http://localhost:3000/api/parent?t=${rotateBody2.token}`)
    );
    expect(freshRes.status).toBe(200);
  });

  it("enforces live auth on POST /api/parent/token and hashed-token lookup on GET /api/parent", async () => {
    setLiveTestEnv();

    // Unauthenticated POST /api/parent/token returns 401
    serverMocks.createSupabaseServerClient.mockResolvedValue(createMockAuthServerClient(null));
    const unauthRes = await rotateParentTokenPost(
      new NextRequest("http://localhost:3000/api/parent/token", { method: "POST" })
    );
    expect(unauthRes.status).toBe(401);

    // Authenticated Imran rotates token -> stored as SHA-256 hash
    let storedHash: string | null = null;
    const serviceClient = createMockServiceClient({
      tables: {
        family_members: (q) => {
          if (q.columns?.includes("phone_e164")) {
            return { data: [IMRAN_MEMBER_ROW], error: null };
          }
          return {
            data: applyQueryFilters(
              [
                { id: IMRAN_MEMBER_ID, family_id: FAMILY_ID, canonical_name: "Imran", role: "admin" },
                { id: BABA_MEMBER_ID, family_id: FAMILY_ID, canonical_name: "Baba", role: "parent" },
              ],
              q.filters
            ),
            error: null,
          };
        },
        families: (q) => {
          if (q.op === "update") {
            const payload = q.payload as { parent_access_token_hash: string };
            storedHash = payload.parent_access_token_hash;
            return { data: { id: FAMILY_ID }, error: null };
          }
          const rows = [
            {
              id: FAMILY_ID,
              name: "Shaik Family",
              family_timezone: "Asia/Kolkata",
              kill_switch_active: false,
              parent_access_token_hash: storedHash,
            },
          ];
          return { data: applyQueryFilters(rows, q.filters), error: null };
        },
        calendar_items: (q) => {
          const rows = [
            {
              id: "cal-live-family",
              family_id: FAMILY_ID,
              subject_member_id: BABA_MEMBER_ID,
              intent_type: "family_event",
              event_type: "travel",
              title: "Imran Visit",
              host_or_doctor: "Imran",
              venue: "Demo City",
              city: "Demo City",
              event_date: "2099-12-20",
              event_time: "18:00",
              date_certainty: "booked_slot",
              visibility: "family",
              status: "confirmed",
              confidence: 0.99,
              created_at: "2026-12-01T00:00:00.000Z",
            },
            {
              id: "cal-live-surprise",
              family_id: FAMILY_ID,
              subject_member_id: BABA_MEMBER_ID,
              intent_type: "family_event",
              event_type: "surprise",
              title: "Secret Surprise Gift",
              host_or_doctor: null,
              venue: null,
              city: null,
              event_date: "2099-12-21",
              event_time: null,
              date_certainty: "booked_slot",
              visibility: "caregivers_only",
              status: "tentative",
              confidence: 0.99,
              created_at: "2026-12-01T00:00:00.000Z",
            },
          ];
          return { data: applyQueryFilters(rows, q.filters), error: null };
        },
        medical_visits: (q) => {
          const rows = [
            {
              id: "vis-live-ok",
              family_id: FAMILY_ID,
              patient_member_id: BABA_MEMBER_ID,
              visit_date: "2026-12-02",
              doctor_name: "Dr. Prasad",
              hospital_name: "Demo City Clinic",
              prescriptions_verbatim: ["Continue daily walk"],
              lab_values_verbatim: [],
              diff_summary: null,
              dakhini_recap_script: "Sab normal hai.",
              verification_status: "verified",
              verified_by_member_id: IMRAN_MEMBER_ID,
              verified_at: "2026-12-02T12:00:00.000Z",
              created_at: "2026-12-02T11:00:00.000Z",
            },
            {
              id: "vis-live-pending",
              family_id: FAMILY_ID,
              patient_member_id: BABA_MEMBER_ID,
              visit_date: "2026-12-05",
              doctor_name: "Unverified Doc",
              hospital_name: null,
              prescriptions_verbatim: [],
              lab_values_verbatim: [],
              diff_summary: null,
              dakhini_recap_script: "DO NOT LEAK",
              verification_status: "pending_caregiver",
              verified_by_member_id: null,
              verified_at: null,
              created_at: "2026-12-05T11:00:00.000Z",
            },
          ];
          return { data: applyQueryFilters(rows, q.filters), error: null };
        },
        audit_log: () => ({ data: [{ id: "audit-1" }], error: null }),
      },
    });

    serverMocks.createSupabaseServerClient.mockResolvedValue(createMockAuthServerClient(IMRAN_USER));
    serverMocks.createSupabaseServiceClient.mockReturnValue(serviceClient);

    const rotRes = await rotateParentTokenPost(
      new NextRequest("http://localhost:3000/api/parent/token", { method: "POST" })
    );
    expect(rotRes.status).toBe(200);
    const rotJson = (await rotRes.json()) as { token: string };
    expect(storedHash).toBe(sha256Hex(rotJson.token));

    // Fetch live parent data with valid token
    const okRes = await parentGet(
      new NextRequest(`http://localhost:3000/api/parent?t=${rotJson.token}`)
    );
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    const okStr = JSON.stringify(okJson);
    expect(okStr).toContain("Imran Visit");
    expect(okStr).toContain("Sab normal hai.");
    expect(okStr).not.toContain("Secret Surprise Gift");
    expect(okStr).not.toContain("DO NOT LEAK");
    expect(okStr).not.toContain("+81");

    // Wrong token is rejected 401
    const badRes = await parentGet(
      new NextRequest("http://localhost:3000/api/parent?t=0123456789abcdef0123456789abcdef")
    );
    expect(badRes.status).toBe(401);
  });
});
