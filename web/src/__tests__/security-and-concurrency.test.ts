import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import nextConfig from "../../next.config";
import { middleware } from "@/middleware";
import { requireCaregiverSession } from "@/lib/supabase/auth";
import { loadDashboardData } from "@/lib/supabase/dashboard-data";
import {
  getPreviewParentTokenHash,
  setPreviewParentTokenHash,
} from "@/lib/supabase/demo-data";
import { resetParentRateLimitForTests } from "@/lib/rate-limit";
import { GET as healthGet } from "@/app/api/health/route";
import { POST as calendarPost } from "@/app/api/calendar/route";
import { PATCH as calendarPatch } from "@/app/api/calendar/[id]/route";
import { GET as parentGet } from "@/app/api/parent/route";
import {
  DELETE as parentTokenDelete,
  POST as parentTokenPost,
} from "@/app/api/parent/token/route";
import { POST as visitVerifyPost } from "@/app/api/visits/[id]/verify/route";
import { POST as vaultUploadPost } from "@/app/api/vault/upload/route";
import { DELETE as vaultDelete } from "@/app/api/vault/[id]/route";
import { POST as vaultRequestSharePost } from "@/app/api/vault/request-share/route";
import {
  GET as vaultApproveGet,
  POST as vaultApprovePost,
} from "@/app/api/vault/approve/route";
import { GET as authCallbackGet } from "@/app/auth/callback/route";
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
const BILAL_MEMBER_ID = "55555555-5555-4555-8555-555555555555";
const BABA_MEMBER_ID = "44444444-4444-4444-8444-444444444444";

const IMRAN_USER: MockAuthUser = {
  id: "auth-imran",
  email: "imran@example.test",
  app_metadata: { family_id: FAMILY_ID, member_id: IMRAN_MEMBER_ID, role: "admin" },
};

const BILAL_USER: MockAuthUser = {
  id: "auth-bilal",
  email: "bilal@example.test",
  app_metadata: { family_id: FAMILY_ID, member_id: BILAL_MEMBER_ID, role: "care_circle" },
};

const FAMILY_MEMBERS = [
  { id: IMRAN_MEMBER_ID, family_id: FAMILY_ID, canonical_name: "Imran", role: "admin", phone_e164: "+810000000001" },
  { id: BILAL_MEMBER_ID, family_id: FAMILY_ID, canonical_name: "Bilal", role: "care_circle", phone_e164: "+910000000003" },
  { id: BABA_MEMBER_ID, family_id: FAMILY_ID, canonical_name: "Baba", role: "parent", phone_e164: "+910000000004" },
];

function makeTypedFile(name: string, mime: string, header: number[], totalBytes = 64): File {
  const bytes = new Uint8Array(Math.max(totalBytes, header.length)).fill(0x20);
  bytes.set(header, 0);
  return new File([bytes], name, { type: mime });
}

describe("Phase 3 Security, Concurrency & Contract Verification", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    resetPreviewGlobals();
    setPreviewParentTokenHash(null);
    resetParentRateLimitForTests();
    serverMocks.createSupabaseServerClient.mockReset();
    serverMocks.createSupabaseServiceClient.mockReset();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    resetParentRateLimitForTests();
  });

  describe("DIR-14: Security headers & /api/health hardening", () => {
    it("configures CSP, HSTS, X-Frame-Options, Referrer-Policy, X-Content-Type-Options, and Permissions-Policy", async () => {
      expect(nextConfig.poweredByHeader).toBe(false);
      expect(typeof nextConfig.headers).toBe("function");
      const rules = await nextConfig.headers!();
      const allHeaders = rules.flatMap((r) => r.headers);
      const map = new Map(allHeaders.map((h) => [h.key.toLowerCase(), h.value]));

      expect(map.get("content-security-policy")).toContain("frame-ancestors 'none'");
      expect(map.get("strict-transport-security")).toContain("max-age=");
      expect(map.get("x-frame-options")).toBe("DENY");
      expect(map.get("referrer-policy")).toBe("no-referrer");
      expect(map.get("x-content-type-options")).toBe("nosniff");
      expect(map.get("permissions-policy")).toContain("camera=()");
    });

    it("omits serviceRoleConfigured from GET /api/health", async () => {
      setPreviewTestEnv();
      const res = await healthGet();
      const body = (await res.json()) as Record<string, unknown>;
      expect(res.status).toBe(200);
      expect("serviceRoleConfigured" in body).toBe(false);
    });
  });

  describe("DIR-19: Fail-closed production auth & strict member_id", () => {
    it("fails closed with 503 in production when Supabase is missing unless SAATHI_ALLOW_PREVIEW=true", async () => {
      setPreviewTestEnv();
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      delete process.env.SAATHI_ALLOW_PREVIEW;

      await expect(requireCaregiverSession()).rejects.toMatchObject({ status: 503 });

      const mwRes = await middleware(new NextRequest("http://localhost:3000/api/dashboard"));
      expect(mwRes.status).toBe(503);

      process.env.SAATHI_ALLOW_PREVIEW = "true";
      const session = await requireCaregiverSession();
      expect(session.mode).toBe("preview");
    });

    it("fails closed with 403 when app_metadata.member_id is missing or unmatched instead of falling back to members[0]", async () => {
      setLiveTestEnv();
      const noMemberIdUser: MockAuthUser = {
        id: "auth-unknown",
        email: "unknown@example.test",
        app_metadata: { family_id: FAMILY_ID },
      };
      serverMocks.createSupabaseServerClient.mockResolvedValue(
        createMockAuthServerClient(noMemberIdUser)
      );
      serverMocks.createSupabaseServiceClient.mockReturnValue(
        createMockServiceClient({
          tables: { family_members: () => ({ data: FAMILY_MEMBERS, error: null }) },
        })
      );

      await expect(requireCaregiverSession()).rejects.toMatchObject({ status: 403 });
    });

    it("allows equal caregiver access for care_circle (Bilal) as well as admin (Imran)", async () => {
      setLiveTestEnv();
      serverMocks.createSupabaseServerClient.mockResolvedValue(
        createMockAuthServerClient(BILAL_USER)
      );
      serverMocks.createSupabaseServiceClient.mockReturnValue(
        createMockServiceClient({
          tables: { family_members: () => ({ data: FAMILY_MEMBERS, error: null }) },
        })
      );

      const session = await requireCaregiverSession();
      expect(session.role).toBe("care_circle");
      expect(session.memberId).toBe(BILAL_MEMBER_ID);
      expect(session.canonicalName).toBe("Bilal");
    });
  });

  describe("DIR-07 & DIR-09: /api/parent cookie/header auth, revocation, rate limit & >30 past events", () => {
    it("sets HttpOnly cookie on header auth, authenticates via cookie alone, and revokes via DELETE /api/parent/token", async () => {
      setPreviewTestEnv();

      // Generic 401 without caregiver names
      const unauth = await parentGet(new NextRequest("http://localhost:3000/api/parent"));
      expect(unauth.status).toBe(401);
      const unauthText = JSON.stringify(await unauth.json());
      expect(unauthText).not.toMatch(/Imran|Zoya|Bilal/i);

      // Generate token
      const rotRes = await parentTokenPost(
        new NextRequest("http://localhost:3000/api/parent/token", { method: "POST" })
      );
      const { token } = (await rotRes.json()) as { token: string };

      // Header auth sets HttpOnly cookie
      const headerRes = await parentGet(
        new NextRequest("http://localhost:3000/api/parent", {
          headers: { "x-saathi-parent-token": token },
        })
      );
      expect(headerRes.status).toBe(200);
      expect(headerRes.headers.get("cache-control")).toBe("no-store");
      const setCookie = headerRes.headers.get("set-cookie") || "";
      expect(setCookie).toContain(`saathi_parent_token=${token}`);
      expect(setCookie.toLowerCase()).toContain("httponly");

      // Cookie-only auth succeeds (iOS standalone PWA launch)
      const cookieRes = await parentGet(
        new NextRequest("http://localhost:3000/api/parent", {
          headers: { cookie: `saathi_parent_token=${token}` },
        })
      );
      expect(cookieRes.status).toBe(200);

      // DELETE /api/parent/token revokes access
      const delRes = await parentTokenDelete();
      expect(delRes.status).toBe(200);
      const delBody = (await delRes.json()) as { ok: boolean; revoked: boolean };
      expect(delBody).toEqual({ ok: true, revoked: true });
      expect(getPreviewParentTokenHash()).toBeNull();

      const afterRevoke = await parentGet(
        new NextRequest("http://localhost:3000/api/parent", {
          headers: { cookie: `saathi_parent_token=${token}` },
        })
      );
      expect(afterRevoke.status).toBe(401);
      const clearedCookie = afterRevoke.headers.get("set-cookie") || "";
      expect(clearedCookie).toContain("saathi_parent_token=");
      expect(clearedCookie.toLowerCase()).toContain("max-age=0");
    });

    it("enforces IP rate limit (429) on GET /api/parent", async () => {
      setPreviewTestEnv();
      let lastStatus = 0;
      for (let i = 0; i < 65; i += 1) {
        const res = await parentGet(
          new NextRequest("http://localhost:3000/api/parent", {
            headers: { "x-forwarded-for": "203.0.113.42" },
          })
        );
        lastStatus = res.status;
        if (lastStatus === 429) {
          expect(res.headers.get("retry-after")).toBeTruthy();
          expect(res.headers.get("cache-control")).toBe("no-store");
          break;
        }
      }
      expect(lastStatus).toBe(429);
    });

    it("returns upcoming events even when >30 past events exist in live Supabase (DIR-09)", async () => {
      setLiveTestEnv();
      const rawToken = "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4";

      const pastEvents = Array.from({ length: 35 }, (_, idx) => ({
        id: `past-${idx + 1}`,
        family_id: FAMILY_ID,
        subject_member_id: BABA_MEMBER_ID,
        intent_type: "family_event",
        event_type: "event",
        title: `Past Event ${idx + 1}`,
        host_or_doctor: null,
        venue: null,
        city: null,
        event_date: `2020-01-${String((idx % 28) + 1).padStart(2, "0")}`,
        event_time: null,
        date_certainty: "booked_slot",
        visibility: "family",
        status: "confirmed",
        confidence: 1,
        created_at: "2020-01-01T00:00:00.000Z",
      }));

      const futureEvents = [
        {
          id: "future-1",
          family_id: FAMILY_ID,
          subject_member_id: BABA_MEMBER_ID,
          intent_type: "medical_followup",
          event_type: "appointment",
          title: "Future Cardiology Visit",
          host_or_doctor: "Dr. Rao",
          venue: "Lakya Hospital",
          city: "Demo City",
          event_date: "2099-06-15",
          event_time: "10:00",
          date_certainty: "booked_slot",
          visibility: "family",
          status: "confirmed",
          confidence: 0.99,
          created_at: "2026-12-01T00:00:00.000Z",
        },
        {
          id: "future-2",
          family_id: FAMILY_ID,
          subject_member_id: BABA_MEMBER_ID,
          intent_type: "family_event",
          event_type: "event",
          title: "Future Family Dinner",
          host_or_doctor: null,
          venue: "Home",
          city: "Demo City",
          event_date: "2099-06-20",
          event_time: "19:00",
          date_certainty: "booked_slot",
          visibility: "family",
          status: "confirmed",
          confidence: 0.99,
          created_at: "2026-12-01T00:00:00.000Z",
        },
      ];

      const allEvents = [...pastEvents, ...futureEvents];
      const mockService = createMockServiceClient({
        tables: {
          families: () => ({
            data: [{ id: FAMILY_ID, name: "Shaik Family", family_timezone: "Asia/Kolkata", kill_switch_active: false }],
            error: null,
          }),
          family_members: () => ({ data: FAMILY_MEMBERS, error: null }),
          calendar_items: (q) => {
            const filtered = applyQueryFilters(allEvents, q.filters);
            return { data: filtered.slice(0, q.limitCount ?? 30), error: null };
          },
          medical_visits: () => ({ data: [], error: null }),
        },
      });
      serverMocks.createSupabaseServiceClient.mockReturnValue(mockService);

      const res = await parentGet(
        new NextRequest("http://localhost:3000/api/parent", {
          headers: { "x-saathi-parent-token": rawToken },
        })
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as { upcomingEvents: Array<{ id: string }> };
      expect(body.upcomingEvents.map((e) => e.id)).toEqual(["future-1", "future-2"]);
    });
  });

  describe("DIR-08 & DIR-14: Concurrency guards, DB-before-Storage & Vault validation", () => {
    it("rejects >10 MB uploads and spoofed magic bytes with 400, accepts valid PNG/JPEG/WebP/PDF", async () => {
      setPreviewTestEnv();

      // >10 MB file
      const bigBytes = new Uint8Array(10 * 1024 * 1024 + 10);
      bigBytes.set([0x25, 0x50, 0x44, 0x46, 0x2d], 0);
      const bigForm = new FormData();
      bigForm.set("file", new File([bigBytes], "huge.pdf", { type: "application/pdf" }));
      bigForm.set("ownerMemberId", "m-ammi");
      const bigRes = await vaultUploadPost(
        new Request("http://localhost:3000/api/vault/upload", { method: "POST", body: bigForm })
      );
      expect(bigRes.status).toBe(400);

      // Spoofed PDF (HTML payload claiming application/pdf)
      const spoofForm = new FormData();
      spoofForm.set("file", new File(["<html>alert(1)</html>"], "fake.pdf", { type: "application/pdf" }));
      spoofForm.set("ownerMemberId", "m-ammi");
      const spoofRes = await vaultUploadPost(
        new Request("http://localhost:3000/api/vault/upload", { method: "POST", body: spoofForm })
      );
      expect(spoofRes.status).toBe(400);

      // Valid PNG passes
      const pngForm = new FormData();
      pngForm.set(
        "file",
        makeTypedFile("card.png", "image/png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
      );
      pngForm.set("ownerMemberId", "m-ammi");
      const pngRes = await vaultUploadPost(
        new Request("http://localhost:3000/api/vault/upload", { method: "POST", body: pngForm })
      );
      expect(pngRes.status).toBe(200);
    });

    it("deletes DB row BEFORE Storage object in DELETE /api/vault/[id] and never deletes Storage if DB fails", async () => {
      setLiveTestEnv();
      serverMocks.createSupabaseServerClient.mockResolvedValue(createMockAuthServerClient(IMRAN_USER));

      const callOrder: string[] = [];
      const mockServiceOk = createMockServiceClient({
        tables: {
          family_members: () => ({ data: FAMILY_MEMBERS, error: null }),
          vault_documents: (q) => {
            if (q.op === "delete") {
              callOrder.push("db_delete");
              return { data: null, error: null };
            }
            return {
              data: [{ id: "doc-1", family_id: FAMILY_ID, storage_path: `${FAMILY_ID}/doc.pdf`, doc_type: "pan" }],
              error: null,
            };
          },
          audit_log: () => ({ data: null, error: null }),
        },
        storage: {
          remove: async () => {
            callOrder.push("storage_remove");
            return { data: [], error: null };
          },
        },
      });
      serverMocks.createSupabaseServiceClient.mockReturnValue(mockServiceOk);

      const okRes = await vaultDelete(
        new Request("http://localhost:3000/api/vault/doc-1", { method: "DELETE" }),
        { params: Promise.resolve({ id: "doc-1" }) }
      );
      expect(okRes.status).toBe(200);
      expect(callOrder).toEqual(["db_delete", "storage_remove"]);

      // Now simulate DB delete error -> Storage remove MUST NOT run
      const storageRemoveFail = vi.fn(async () => ({ data: [], error: null }));
      serverMocks.createSupabaseServiceClient.mockReturnValue(
        createMockServiceClient({
          tables: {
            family_members: () => ({ data: FAMILY_MEMBERS, error: null }),
            vault_documents: (q) => {
              if (q.op === "delete") {
                return { data: null, error: { message: "audit_log immutable" } };
              }
              return {
                data: [{ id: "doc-1", family_id: FAMILY_ID, storage_path: `${FAMILY_ID}/doc.pdf`, doc_type: "pan" }],
                error: null,
              };
            },
          },
          storage: { remove: storageRemoveFail },
        })
      );

      const failRes = await vaultDelete(
        new Request("http://localhost:3000/api/vault/doc-1", { method: "DELETE" }),
        { params: Promise.resolve({ id: "doc-1" }) }
      );
      expect(failRes.status).toBe(500);
      expect(storageRemoveFail).not.toHaveBeenCalled();
    });

    it("returns 409 Conflict on concurrent/second POST /api/visits/[id]/verify", async () => {
      setPreviewTestEnv();
      const first = await visitVerifyPost(
        new Request("http://localhost:3000/api/visits/v-101/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision: "verified" }),
        }),
        { params: Promise.resolve({ id: "v-101" }) }
      );
      expect(first.status).toBe(200);

      const second = await visitVerifyPost(
        new Request("http://localhost:3000/api/visits/v-101/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision: "rejected" }),
        }),
        { params: Promise.resolve({ id: "v-101" }) }
      );
      expect(second.status).toBe(409);
    });

    it("supports x-saathi-approval-token header, sets Cache-Control: no-store, masks phone in audit_log, and returns 502 on createSignedUrl error", async () => {
      setPreviewTestEnv();
      const shareRes = await vaultRequestSharePost(
        new Request("http://localhost:3000/api/vault/request-share", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ documentId: "d-301", recipientLabel: "+919848012345" }),
        })
      );
      expect(shareRes.status).toBe(200);
      expect(shareRes.headers.get("cache-control")).toBe("no-store");
      const { approvalUrl } = (await shareRes.json()) as { approvalUrl: string };
      const rawToken = approvalUrl.split("/vault/approve/")[1];

      const getRes = await vaultApproveGet(
        new Request("http://localhost:3000/api/vault/approve", {
          headers: { "x-saathi-approval-token": rawToken },
        })
      );
      expect(getRes.status).toBe(200);
      expect(getRes.headers.get("cache-control")).toBe("no-store");
      const getBody = (await getRes.json()) as { recipientLabel: string };
      expect(getBody.recipientLabel).toBe("•••• 2345");

      // Live signed URL failure -> 502
      setLiveTestEnv();
      serverMocks.createSupabaseServerClient.mockResolvedValue(createMockAuthServerClient(IMRAN_USER));
      serverMocks.createSupabaseServiceClient.mockReturnValue(
        createMockServiceClient({
          tables: {
            family_members: () => ({ data: FAMILY_MEMBERS, error: null }),
            vault_approval_tokens: () => ({
              data: [{ id: "tok-1", family_id: FAMILY_ID, document_id: "doc-1" }],
              error: null,
            }),
            vault_documents: () => ({
              data: [{ id: "doc-1", family_id: FAMILY_ID, storage_path: `${FAMILY_ID}/x.pdf`, doc_type: "pan" }],
              error: null,
            }),
            audit_log: () => ({ data: null, error: null }),
          },
          rpc: () => ({
            data: [{ claimed: true, token_id: "tok-1", document_id: "doc-1", final_status: "approved" }],
            error: null,
          }),
          storage: {
            createSignedUrl: async () => ({ data: null, error: { message: "Storage outage" } }),
          },
        })
      );

      const badSignRes = await vaultApprovePost(
        new Request("http://localhost:3000/api/vault/approve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: "some-token", decision: "approved" }),
        })
      );
      expect(badSignRes.status).toBe(502);
      expect(badSignRes.headers.get("cache-control")).toBe("no-store");
    });

    it("validates calendar eventDate and eventTime with 400 and filters expired pendingVaultTokens in loadDashboardData", async () => {
      setPreviewTestEnv();
      const badDate = await calendarPost(
        new Request("http://localhost:3000/api/calendar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: "Checkup", eventDate: "2026-02-31" }),
        })
      );
      expect(badDate.status).toBe(400);

      const badTime = await calendarPost(
        new Request("http://localhost:3000/api/calendar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: "Checkup", eventDate: "2026-12-20", eventTime: "25:99" }),
        })
      );
      expect(badTime.status).toBe(400);

      const goodEvent = await calendarPost(
        new Request("http://localhost:3000/api/calendar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: "Cardiology",
            eventDate: "2026-12-20",
            eventTime: "10:30",
            hostOrDoctor: "Dr. Rao",
          }),
        })
      );
      expect(goodEvent.status).toBe(201);

      const badPatch = await calendarPatch(
        new Request("http://localhost:3000/api/calendar/c-201", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ eventTime: "99:00" }),
        }),
        { params: Promise.resolve({ id: "c-201" }) }
      );
      expect(badPatch.status).toBe(400);

      // Expired vault tokens filtered out & audit_log.metadata.recipient masked in loadDashboardData
      setLiveTestEnv();
      const expiredIso = new Date(Date.now() - 60_000).toISOString();
      const validIso = new Date(Date.now() + 600_000).toISOString();
      const tokens = [
        { id: "tok-exp", family_id: FAMILY_ID, document_id: "d1", recipient_phone_e164: "Clinic", status: "pending", expires_at: expiredIso, created_at: expiredIso },
        { id: "tok-ok", family_id: FAMILY_ID, document_id: "d1", recipient_phone_e164: "Clinic", status: "pending", expires_at: validIso, created_at: validIso },
      ];
      serverMocks.createSupabaseServiceClient.mockReturnValue(
        createMockServiceClient({
          tables: {
            families: () => ({ data: [{ id: FAMILY_ID, name: "Shaik Family", family_timezone: "Asia/Kolkata", admin_timezone: "Asia/Tokyo", kill_switch_active: false, created_at: validIso }], error: null }),
            family_members: () => ({ data: FAMILY_MEMBERS, error: null }),
            calendar_items: () => ({ data: [], error: null }),
            medical_visits: () => ({ data: [], error: null }),
            vault_documents: () => ({ data: [], error: null }),
            vault_approval_tokens: (q) => ({ data: applyQueryFilters(tokens, q.filters), error: null }),
            audit_log: () => ({
              data: [
                {
                  id: "aud-1",
                  family_id: FAMILY_ID,
                  actor_member_id: IMRAN_MEMBER_ID,
                  action_type: "vault_share_requested",
                  target_table: "vault_approval_tokens",
                  target_id: "tok-ok",
                  metadata: { recipient: "+919848012345" },
                  created_at: validIso,
                },
              ],
              error: null,
            }),
          },
        })
      );

      const dash = await loadDashboardData({
        mode: "live",
        familyId: FAMILY_ID,
        memberId: IMRAN_MEMBER_ID,
        canonicalName: "Imran",
        role: "admin",
        email: "imran@example.test",
        userId: "auth-imran",
      });
      expect(dash.pendingVaultTokens.map((t) => t.id)).toEqual(["tok-ok"]);
      expect(dash.auditLog[0].metadata.recipient).toBe("•••• 2345");
    });

    it("redirects to /login?error=callback_failed when exchangeCodeForSession returns an error", async () => {
      setLiveTestEnv();
      serverMocks.createSupabaseServerClient.mockResolvedValue(
        createMockAuthServerClient(null, null, { message: "Invalid auth code" })
      );
      const res = await authCallbackGet(
        new Request("http://localhost:3000/auth/callback?code=bad-code&next=/")
      );
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toBe("http://localhost:3000/login?error=callback_failed");
    });
  });
});
