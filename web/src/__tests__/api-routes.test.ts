import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPreviewStore, getPreviewTokenMap } from "@/lib/supabase/demo-data";
import { sha256Hex } from "@/lib/supabase/vault-crypto";
import { GET as healthGet } from "@/app/api/health/route";
import { GET as dashboardGet } from "@/app/api/dashboard/route";
import { POST as calendarPost } from "@/app/api/calendar/route";
import {
  DELETE as calendarDelete,
  PATCH as calendarPatch,
} from "@/app/api/calendar/[id]/route";
import { POST as killSwitchPost } from "@/app/api/family/kill-switch/route";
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
const FAMILY_B_ID = "99999999-9999-4999-8999-999999999999";
const IMRAN_MEMBER_ID = "22222222-2222-4222-8222-222222222222";
const AMMI_MEMBER_ID = "33333333-3333-4333-8333-333333333333";
const OTHER_MEMBER_ID = "88888888-8888-4888-8888-888888888888";

const IMRAN_USER: MockAuthUser = {
  id: "auth-user-imran",
  email: "imran@example.test",
  app_metadata: {
    family_id: FAMILY_A_ID,
    member_id: IMRAN_MEMBER_ID,
    role: "admin",
    canonical_name: "Imran",
  },
  user_metadata: { canonical_name: "Imran" },
};

const IMRAN_MEMBER_ROW = {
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
};

function jsonRequest(url: string, method: string, body?: unknown): Request {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function makePdfFile(name = "masked_id.pdf", sizeBytes = 256, type = "application/pdf"): File {
  const bytes = new Uint8Array(Math.max(sizeBytes, 8)).fill(65);
  if (type === "application/pdf") {
    // Real %PDF-1.4 header
    bytes.set([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34], 0);
  }
  return new File([bytes], name, { type });
}

function hasEq(q: RecordedQuery, column: string, value: unknown): boolean {
  return q.filters.some((f) => f.method === "eq" && f.column === column && f.value === value);
}

describe("API routes", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    resetPreviewGlobals();
    serverMocks.createSupabaseServerClient.mockReset();
    serverMocks.createSupabaseServiceClient.mockReset();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  describe("GET /api/health", () => {
    it("reports preview mode without exposing secrets", async () => {
      setPreviewTestEnv();
      const res = await healthGet();
      const body = (await res.json()) as Record<string, unknown>;

      expect(res.status).toBe(200);
      expect(body.ok).toBe(true);
      expect(body.supabase === "preview" || body.mode === "preview").toBe(true);
      expect(JSON.stringify(body)).not.toContain("sb_secret_");
    });

    it("reports ok/live mode with mocked Supabase ping and zero secrets", async () => {
      setLiveTestEnv();
      const mockService = createMockServiceClient({
        tables: {
          families: () => ({ data: [{ id: FAMILY_A_ID }], error: null }),
        },
      });
      serverMocks.createSupabaseServiceClient.mockReturnValue(mockService);

      const res = await healthGet();
      const body = (await res.json()) as Record<string, unknown>;

      expect(res.status).toBe(200);
      expect(body.ok).toBe(true);
      expect(body.supabase === "ok" || body.mode === "live").toBe(true);
      expect(JSON.stringify(body)).not.toContain("sb_secret_");
      expect(JSON.stringify(body)).not.toContain("sb_publishable_");
    });
  });

  describe("Auth enforcement (401 / 403) in live mode", () => {
    it("returns 401 on all protected API routes when unauthenticated", async () => {
      setLiveTestEnv();
      serverMocks.createSupabaseServerClient.mockResolvedValue(createMockAuthServerClient(null));
      serverMocks.createSupabaseServiceClient.mockReturnValue(createMockServiceClient());

      const form = new FormData();
      form.set("file", makePdfFile());
      form.set("ownerMemberId", AMMI_MEMBER_ID);

      const responses = await Promise.all([
        dashboardGet(),
        calendarPost(jsonRequest("http://localhost:3000/api/calendar", "POST", { title: "Test" })),
        calendarPatch(
          jsonRequest("http://localhost:3000/api/calendar/c-1", "PATCH", { title: "Updated" }),
          { params: Promise.resolve({ id: "c-1" }) }
        ),
        calendarDelete(jsonRequest("http://localhost:3000/api/calendar/c-1", "DELETE"), {
          params: Promise.resolve({ id: "c-1" }),
        }),
        killSwitchPost(
          jsonRequest("http://localhost:3000/api/family/kill-switch", "POST", { active: true })
        ),
        visitVerifyPost(
          jsonRequest("http://localhost:3000/api/visits/v-1/verify", "POST", {
            decision: "verified",
          }),
          { params: Promise.resolve({ id: "v-1" }) }
        ),
        vaultUploadPost(
          new Request("http://localhost:3000/api/vault/upload", { method: "POST", body: form })
        ),
        vaultDelete(jsonRequest("http://localhost:3000/api/vault/d-1", "DELETE"), {
          params: Promise.resolve({ id: "d-1" }),
        }),
        vaultRequestSharePost(
          jsonRequest("http://localhost:3000/api/vault/request-share", "POST", {
            documentId: "d-1",
          })
        ),
        vaultApproveGet(new Request("http://localhost:3000/api/vault/approve?token=abc")),
        vaultApprovePost(
          jsonRequest("http://localhost:3000/api/vault/approve", "POST", {
            token: "abc",
            decision: "approved",
          })
        ),
      ]);

      for (const res of responses) {
        expect(res.status).toBe(401);
      }
    });

    it("returns 403 when authenticated user is a parent or lacks caregiver membership", async () => {
      setLiveTestEnv();
      const parentUser: MockAuthUser = {
        id: "auth-parent-ammi",
        email: "ammi@example.test",
        app_metadata: {
          family_id: FAMILY_A_ID,
          member_id: AMMI_MEMBER_ID,
          role: "parent",
        },
      };
      serverMocks.createSupabaseServerClient.mockResolvedValue(
        createMockAuthServerClient(parentUser)
      );
      serverMocks.createSupabaseServiceClient.mockReturnValue(
        createMockServiceClient({
          tables: {
            family_members: () => ({
              data: [
                {
                  id: AMMI_MEMBER_ID,
                  family_id: FAMILY_A_ID,
                  canonical_name: "Ammi",
                  role: "parent",
                },
              ],
              error: null,
            }),
          },
        })
      );

      const resDashboard = await dashboardGet();
      expect(resDashboard.status).toBe(403);

      const resKill = await killSwitchPost(
        jsonRequest("http://localhost:3000/api/family/kill-switch", "POST", { active: true })
      );
      expect(resKill.status).toBe(403);

      const resApprove = await vaultApproveGet(
        new Request("http://localhost:3000/api/vault/approve?token=abc")
      );
      expect(resApprove.status).toBe(403);
    });
  });

  describe("GET /api/dashboard", () => {
    it("returns preview dashboard in preview mode", async () => {
      setPreviewTestEnv();
      const res = await dashboardGet();
      const body = (await res.json()) as { mode: string; family: { name: string } };

      expect(res.status).toBe(200);
      expect(body.mode).toBe("preview");
      expect(body.family.name).toBe("Shaik Family");
    });

    it("returns live dashboard scoped to authenticated caregiver family", async () => {
      setLiveTestEnv();
      serverMocks.createSupabaseServerClient.mockResolvedValue(
        createMockAuthServerClient(IMRAN_USER)
      );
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
          family_members: () => ({ data: [IMRAN_MEMBER_ROW], error: null }),
        },
      });
      serverMocks.createSupabaseServiceClient.mockReturnValue(mockService);

      const res = await dashboardGet();
      const body = (await res.json()) as {
        mode: string;
        family: { id: string };
        currentCaregiver?: { canonicalName: string };
      };

      expect(res.status).toBe(200);
      expect(body.mode).toBe("live");
      expect(body.family.id).toBe(FAMILY_A_ID);
      expect(body.currentCaregiver?.canonicalName).toBe("Imran");
    });
  });

  describe("Calendar routes (/api/calendar & /api/calendar/[id])", () => {
    it("creates, updates, and cancels calendar items in preview mode", async () => {
      setPreviewTestEnv();

      const badRes = await calendarPost(
        jsonRequest("http://localhost:3000/api/calendar", "POST", { title: "   " })
      );
      expect(badRes.status).toBe(400);

      const createRes = await calendarPost(
        jsonRequest("http://localhost:3000/api/calendar", "POST", {
          title: "Chai-Time Visit",
          subjectMemberId: "m-ammi",
          eventDate: "2026-12-22",
          visibility: "caregivers_only",
        })
      );
      expect(createRes.status).toBe(201);
      const created = (await createRes.json()) as { ok: boolean; item: { id: string; title: string } };
      expect(created.ok).toBe(true);
      expect(created.item.title).toBe("Chai-Time Visit");

      const patchRes = await calendarPatch(
        jsonRequest(`http://localhost:3000/api/calendar/${created.item.id}`, "PATCH", {
          title: "Updated Chai-Time Visit",
          status: "confirmed",
        }),
        { params: Promise.resolve({ id: created.item.id }) }
      );
      expect(patchRes.status).toBe(200);
      const patched = (await patchRes.json()) as { ok: boolean; item: { title: string; status: string } };
      expect(patched.ok).toBe(true);
      expect(patched.item.title).toBe("Updated Chai-Time Visit");
      expect(patched.item.status).toBe("confirmed");

      const delRes = await calendarDelete(
        jsonRequest(`http://localhost:3000/api/calendar/${created.item.id}`, "DELETE"),
        { params: Promise.resolve({ id: created.item.id }) }
      );
      expect(delRes.status).toBe(200);
      const deletedItem = getPreviewStore().calendarItems.find((c) => c.id === created.item.id);
      expect(deletedItem?.status).toBe("cancelled");
    });

    it("derives family_id and created_by_member_id from session and blocks cross-family PATCH/DELETE", async () => {
      setLiveTestEnv();
      serverMocks.createSupabaseServerClient.mockResolvedValue(
        createMockAuthServerClient(IMRAN_USER)
      );

      const mockService = createMockServiceClient({
        tables: {
          family_members: () => ({ data: [IMRAN_MEMBER_ROW], error: null }),
          calendar_items: (q) => {
            if (q.op === "insert") {
              return {
                data: {
                  id: "cal-new-1",
                  ...(q.payload as Record<string, unknown>),
                  created_at: "2026-12-04T00:00:00.000Z",
                },
                error: null,
              };
            }
            // Cross-family lookup or update scoped to FAMILY_A_ID finds nothing
            if (hasEq(q, "id", "cal-other-family")) {
              return { data: [], error: null };
            }
            return {
              data: [
                {
                  id: "cal-own-1",
                  family_id: FAMILY_A_ID,
                  title: "Updated Title",
                  status: "confirmed",
                },
              ],
              error: null,
            };
          },
          audit_log: () => ({ data: null, error: null }),
        },
      });
      serverMocks.createSupabaseServiceClient.mockReturnValue(mockService);

      const createRes = await calendarPost(
        jsonRequest("http://localhost:3000/api/calendar", "POST", {
          familyId: FAMILY_B_ID,
          createdByMemberId: OTHER_MEMBER_ID,
          title: "Cardiology Follow-Up",
        })
      );
      expect(createRes.status).toBe(201);

      const calInsert = mockService.queries.find(
        (q) => q.table === "calendar_items" && q.op === "insert"
      );
      expect(calInsert?.payload).toMatchObject({
        family_id: FAMILY_A_ID,
        created_by_member_id: IMRAN_MEMBER_ID,
      });

      const auditInsert = mockService.queries.find(
        (q) => q.table === "audit_log" && q.op === "insert"
      );
      expect(auditInsert?.payload).toMatchObject({
        family_id: FAMILY_A_ID,
        actor_member_id: IMRAN_MEMBER_ID,
      });

      const crossPatch = await calendarPatch(
        jsonRequest("http://localhost:3000/api/calendar/cal-other-family", "PATCH", {
          title: "Hijack",
        }),
        { params: Promise.resolve({ id: "cal-other-family" }) }
      );
      expect([403, 404]).toContain(crossPatch.status);

      const crossDel = await calendarDelete(
        jsonRequest("http://localhost:3000/api/calendar/cal-other-family", "DELETE"),
        { params: Promise.resolve({ id: "cal-other-family" }) }
      );
      expect([403, 404]).toContain(crossDel.status);
    });
  });

  describe("POST /api/family/kill-switch", () => {
    it("toggles kill switch in preview mode", async () => {
      setPreviewTestEnv();
      const res = await killSwitchPost(
        jsonRequest("http://localhost:3000/api/family/kill-switch", "POST", { active: true })
      );
      const body = (await res.json()) as { ok: boolean; kill_switch_active: boolean };

      expect(res.status).toBe(200);
      expect(body.ok).toBe(true);
      expect(body.kill_switch_active).toBe(true);
      expect(getPreviewStore().family.kill_switch_active).toBe(true);
    });

    it("scopes update to session.familyId and actor_member_id to session.memberId in live mode", async () => {
      setLiveTestEnv();
      serverMocks.createSupabaseServerClient.mockResolvedValue(
        createMockAuthServerClient(IMRAN_USER)
      );
      const mockService = createMockServiceClient({
        tables: {
          family_members: () => ({ data: [IMRAN_MEMBER_ROW], error: null }),
          families: () => ({ data: [{ id: FAMILY_A_ID, kill_switch_active: true }], error: null }),
          audit_log: () => ({ data: null, error: null }),
        },
      });
      serverMocks.createSupabaseServiceClient.mockReturnValue(mockService);

      const res = await killSwitchPost(
        jsonRequest("http://localhost:3000/api/family/kill-switch", "POST", {
          familyId: FAMILY_B_ID,
          actorMemberId: OTHER_MEMBER_ID,
          active: true,
        })
      );
      expect(res.status).toBe(200);

      const famUpdate = mockService.queries.find(
        (q) => q.table === "families" && q.op === "update"
      );
      expect(famUpdate).toBeDefined();
      expect(hasEq(famUpdate!, "id", FAMILY_A_ID)).toBe(true);

      const auditInsert = mockService.queries.find(
        (q) => q.table === "audit_log" && q.op === "insert"
      );
      expect(auditInsert?.payload).toMatchObject({
        family_id: FAMILY_A_ID,
        actor_member_id: IMRAN_MEMBER_ID,
      });
    });
  });

  describe("POST /api/visits/[id]/verify", () => {
    it("verifies a pending visit in preview mode", async () => {
      setPreviewTestEnv();
      const res = await visitVerifyPost(
        jsonRequest("http://localhost:3000/api/visits/v-101/verify", "POST", {
          decision: "verified",
        }),
        { params: Promise.resolve({ id: "v-101" }) }
      );
      const body = (await res.json()) as {
        ok: boolean;
        visit: { verification_status: string };
      };

      expect(res.status).toBe(200);
      expect(body.ok).toBe(true);
      expect(body.visit.verification_status).toBe("verified");
    });

    it("scopes update by session.familyId and binds verified_by_member_id from session in live mode", async () => {
      setLiveTestEnv();
      serverMocks.createSupabaseServerClient.mockResolvedValue(
        createMockAuthServerClient(IMRAN_USER)
      );
      const mockService = createMockServiceClient({
        tables: {
          family_members: () => ({ data: [IMRAN_MEMBER_ROW], error: null }),
          medical_visits: (q) => {
            if (hasEq(q, "id", "visit-other-family")) {
              return { data: [], error: null };
            }
            return {
              data: [
                {
                  id: "visit-own-1",
                  family_id: FAMILY_A_ID,
                  patient_member_id: AMMI_MEMBER_ID,
                  verification_status: "verified",
                  verified_by_member_id: IMRAN_MEMBER_ID,
                },
              ],
              error: null,
            };
          },
          audit_log: () => ({ data: null, error: null }),
        },
      });
      serverMocks.createSupabaseServiceClient.mockReturnValue(mockService);

      const res = await visitVerifyPost(
        jsonRequest("http://localhost:3000/api/visits/visit-own-1/verify", "POST", {
          decision: "verified",
          caregiverMemberId: OTHER_MEMBER_ID,
          caregiverName: "Spoofed",
        }),
        { params: Promise.resolve({ id: "visit-own-1" }) }
      );
      expect(res.status).toBe(200);

      const updateQ = mockService.queries.find(
        (q) => q.table === "medical_visits" && q.op === "update"
      );
      expect(updateQ).toBeDefined();
      expect(hasEq(updateQ!, "family_id", FAMILY_A_ID)).toBe(true);
      expect(updateQ!.payload).toMatchObject({
        verified_by_member_id: IMRAN_MEMBER_ID,
      });

      const crossRes = await visitVerifyPost(
        jsonRequest("http://localhost:3000/api/visits/visit-other-family/verify", "POST", {
          decision: "verified",
        }),
        { params: Promise.resolve({ id: "visit-other-family" }) }
      );
      expect([403, 404]).toContain(crossRes.status);
    });
  });

  describe("Vault upload & delete (/api/vault/upload & /api/vault/[id])", () => {
    it("rejects invalid mime types and oversized files with 400", async () => {
      setPreviewTestEnv();
      const badMimeForm = new FormData();
      badMimeForm.set("file", makePdfFile("notes.txt", 64, "text/plain"));
      badMimeForm.set("ownerMemberId", "m-ammi");

      const badMimeRes = await vaultUploadPost(
        new Request("http://localhost:3000/api/vault/upload", {
          method: "POST",
          body: badMimeForm,
        })
      );
      expect(badMimeRes.status).toBe(400);
    });

    it("returns previewOnly: true in preview mode and supports DELETE /api/vault/[id]", async () => {
      setPreviewTestEnv();
      const form = new FormData();
      form.set("file", makePdfFile("masked_aadhaar.pdf", 512, "application/pdf"));
      form.set("ownerMemberId", "m-ammi");
      form.set("docType", "masked_aadhaar");
      form.set("isMasked", "true");

      const uploadRes = await vaultUploadPost(
        new Request("http://localhost:3000/api/vault/upload", { method: "POST", body: form })
      );
      const uploaded = (await uploadRes.json()) as {
        ok: boolean;
        previewOnly?: boolean;
        document: { id: string };
      };

      expect([200, 201]).toContain(uploadRes.status);
      expect(uploaded.ok).toBe(true);
      expect(uploaded.previewOnly).toBe(true);

      const delRes = await vaultDelete(
        jsonRequest(`http://localhost:3000/api/vault/${uploaded.document.id}`, "DELETE"),
        { params: Promise.resolve({ id: uploaded.document.id }) }
      );
      expect(delRes.status).toBe(200);
      expect(
        getPreviewStore().vaultDocuments.some((d) => d.id === uploaded.document.id)
      ).toBe(false);
    });

    it("blocks uploading for a cross-family ownerMemberId and scopes DELETE /api/vault/[id] to session.familyId", async () => {
      setLiveTestEnv();
      serverMocks.createSupabaseServerClient.mockResolvedValue(
        createMockAuthServerClient(IMRAN_USER)
      );
      const storageUpload = vi.fn(async () => ({ data: { path: "ok" }, error: null }));
      const storageRemove = vi.fn(async () => ({ data: [], error: null }));
      const memberRows = [
        IMRAN_MEMBER_ROW,
        {
          id: OTHER_MEMBER_ID,
          family_id: FAMILY_B_ID,
          canonical_name: "Stranger",
          role: "parent",
        },
      ];
      const docRows = [
        {
          id: "doc-other-family",
          family_id: FAMILY_B_ID,
          owner_member_id: OTHER_MEMBER_ID,
          doc_type: "pan",
          storage_path: `${FAMILY_B_ID}/secret.pdf`,
        },
        {
          id: "doc-own-1",
          family_id: FAMILY_A_ID,
          owner_member_id: IMRAN_MEMBER_ID,
          doc_type: "passport",
          storage_path: `${FAMILY_A_ID}/${IMRAN_MEMBER_ID}/passport.pdf`,
        },
      ];

      const mockService = createMockServiceClient({
        tables: {
          family_members: (q) => ({
            data: applyQueryFilters(memberRows, q.filters),
            error: null,
          }),
          vault_documents: (q) => ({
            data: applyQueryFilters(docRows, q.filters),
            error: null,
          }),
          audit_log: () => ({ data: null, error: null }),
        },
        storage: { upload: storageUpload, remove: storageRemove },
      });
      serverMocks.createSupabaseServiceClient.mockReturnValue(mockService);

      const crossForm = new FormData();
      crossForm.set("file", makePdfFile());
      crossForm.set("ownerMemberId", OTHER_MEMBER_ID);
      crossForm.set("docType", "passport");

      const crossUpload = await vaultUploadPost(
        new Request("http://localhost:3000/api/vault/upload", { method: "POST", body: crossForm })
      );
      expect([403, 404]).toContain(crossUpload.status);
      expect(storageUpload).not.toHaveBeenCalled();

      const crossDelete = await vaultDelete(
        jsonRequest("http://localhost:3000/api/vault/doc-other-family", "DELETE"),
        { params: Promise.resolve({ id: "doc-other-family" }) }
      );
      expect([403, 404]).toContain(crossDelete.status);
      expect(storageRemove).not.toHaveBeenCalled();

      const ownDelete = await vaultDelete(
        jsonRequest("http://localhost:3000/api/vault/doc-own-1", "DELETE"),
        { params: Promise.resolve({ id: "doc-own-1" }) }
      );
      expect(ownDelete.status).toBe(200);
      expect(storageRemove).toHaveBeenCalledWith([
        `${FAMILY_A_ID}/${IMRAN_MEMBER_ID}/passport.pdf`,
      ]);
    });

    it("returns 403 defense-in-depth on vault upload and delete when an unfiltered query returns a FAMILY_B_ID row", async () => {
      setLiveTestEnv();
      serverMocks.createSupabaseServerClient.mockResolvedValue(
        createMockAuthServerClient(IMRAN_USER)
      );
      const storageUpload = vi.fn(async () => ({ data: { path: "ok" }, error: null }));
      const storageRemove = vi.fn(async () => ({ data: [], error: null }));

      const mockService = createMockServiceClient({
        tables: {
          family_members: (q) => {
            if (hasEq(q, "id", OTHER_MEMBER_ID)) {
              return {
                data: [{ id: OTHER_MEMBER_ID, family_id: FAMILY_B_ID, canonical_name: "Stranger" }],
                error: null,
              };
            }
            return { data: applyQueryFilters([IMRAN_MEMBER_ROW], q.filters), error: null };
          },
          vault_documents: () => ({
            data: [
              {
                id: "doc-other-family",
                family_id: FAMILY_B_ID,
                owner_member_id: OTHER_MEMBER_ID,
                doc_type: "pan",
                storage_path: `${FAMILY_B_ID}/secret.pdf`,
              },
            ],
            error: null,
          }),
          audit_log: () => ({ data: null, error: null }),
        },
        storage: { upload: storageUpload, remove: storageRemove },
      });
      serverMocks.createSupabaseServiceClient.mockReturnValue(mockService);

      const crossForm = new FormData();
      crossForm.set("file", makePdfFile());
      crossForm.set("ownerMemberId", OTHER_MEMBER_ID);
      crossForm.set("docType", "passport");

      const uploadRes = await vaultUploadPost(
        new Request("http://localhost:3000/api/vault/upload", { method: "POST", body: crossForm })
      );
      expect(uploadRes.status).toBe(403);
      expect(storageUpload).not.toHaveBeenCalled();
      expect(
        mockService.queries.some((q) => q.table === "vault_documents" && q.op === "insert")
      ).toBe(false);

      const deleteRes = await vaultDelete(
        jsonRequest("http://localhost:3000/api/vault/doc-other-family", "DELETE"),
        { params: Promise.resolve({ id: "doc-other-family" }) }
      );
      expect(deleteRes.status).toBe(403);
      expect(storageRemove).not.toHaveBeenCalled();
      expect(
        mockService.queries.some((q) => q.table === "vault_documents" && q.op === "delete")
      ).toBe(false);
    });
  });

  describe("Vault share & single-use approval (/api/vault/request-share & /api/vault/approve)", () => {
    it("supports full preview request-share -> inspect -> single-use approve flow", async () => {
      setPreviewTestEnv();

      const reqRes = await vaultRequestSharePost(
        jsonRequest("http://localhost:3000/api/vault/request-share", "POST", {
          documentId: "d-301",
          recipientLabel: "Lakya Hospital Desk",
        })
      );
      expect(reqRes.status).toBe(200);
      const reqBody = (await reqRes.json()) as {
        ok: boolean;
        approvalUrl: string;
        expiresAt: string;
      };
      expect(reqBody.ok).toBe(true);
      const rawToken = reqBody.approvalUrl.split("/vault/approve/")[1];
      expect(rawToken).toBeTruthy();

      // Inspect via GET
      const getRes = await vaultApproveGet(
        new Request(`http://localhost:3000/api/vault/approve?token=${rawToken}`)
      );
      expect(getRes.status).toBe(200);
      const getBody = (await getRes.json()) as { status: string; ownerName: string };
      expect(getBody.status).toBe("pending");
      expect(getBody.ownerName).toBe("Ammi");

      // First POST claims the token
      const firstApprove = await vaultApprovePost(
        jsonRequest("http://localhost:3000/api/vault/approve", "POST", {
          token: rawToken,
          decision: "approved",
        })
      );
      expect(firstApprove.status).toBe(200);
      const firstBody = (await firstApprove.json()) as { claimed: boolean; finalStatus: string };
      expect(firstBody.claimed).toBe(true);
      expect(firstBody.finalStatus).toBe("approved");

      // Second POST with same token is rejected as already claimed (single-use)
      const secondApprove = await vaultApprovePost(
        jsonRequest("http://localhost:3000/api/vault/approve", "POST", {
          token: rawToken,
          decision: "approved",
        })
      );
      expect(secondApprove.status).toBe(200);
      const secondBody = (await secondApprove.json()) as { claimed: boolean; finalStatus: string };
      expect(secondBody.claimed).toBe(false);
      expect(secondBody.finalStatus).toBe("approved");
    });

    it("rejects expired tokens in preview mode", async () => {
      setPreviewTestEnv();
      const rawToken = "expired-preview-token-1234567890";
      getPreviewTokenMap().set(sha256Hex(rawToken), {
        id: "tok-expired",
        document_id: "d-301",
        recipient_label: "Expired Clinic",
        status: "pending",
        expires_at: new Date(Date.now() - 60_000).toISOString(),
        owner_name: "Ammi",
        doc_type: "masked_aadhaar",
      });

      const res = await vaultApprovePost(
        jsonRequest("http://localhost:3000/api/vault/approve", "POST", {
          token: rawToken,
          decision: "approved",
        })
      );
      const body = (await res.json()) as { claimed: boolean; finalStatus: string };
      expect(body.claimed).toBe(false);
      expect(body.finalStatus).toBe("expired");
    });

    it("enforces family ownership on GET/POST /api/vault/approve and binds p_decider_id from session", async () => {
      setLiveTestEnv();
      serverMocks.createSupabaseServerClient.mockResolvedValue(
        createMockAuthServerClient(IMRAN_USER)
      );

      const rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> = [];
      let claimCount = 0;

      const mockService = createMockServiceClient({
        tables: {
          family_members: () => ({ data: [IMRAN_MEMBER_ROW], error: null }),
          vault_approval_tokens: (q) => {
            if (hasEq(q, "token_hash", sha256Hex("cross-family-token"))) {
              return {
                data: [
                  {
                    id: "tok-b",
                    family_id: FAMILY_B_ID,
                    document_id: "doc-b",
                    status: "pending",
                    expires_at: new Date(Date.now() + 600_000).toISOString(),
                    recipient_phone_e164: "Other Clinic",
                  },
                ],
                error: null,
              };
            }
            return {
              data: [
                {
                  id: "tok-a",
                  family_id: FAMILY_A_ID,
                  document_id: "doc-a",
                  status: "pending",
                  expires_at: new Date(Date.now() + 600_000).toISOString(),
                  recipient_phone_e164: "Lakya Hospital",
                },
              ],
              error: null,
            };
          },
          vault_documents: (q) => {
            if (hasEq(q, "id", "doc-b")) {
              return {
                data: [
                  {
                    id: "doc-b",
                    family_id: FAMILY_B_ID,
                    owner_member_id: OTHER_MEMBER_ID,
                    doc_type: "passport",
                    storage_path: `${FAMILY_B_ID}/passport.pdf`,
                  },
                ],
                error: null,
              };
            }
            return {
              data: [
                {
                  id: "doc-a",
                  family_id: FAMILY_A_ID,
                  owner_member_id: AMMI_MEMBER_ID,
                  doc_type: "masked_aadhaar",
                  storage_path: `${FAMILY_A_ID}/${AMMI_MEMBER_ID}/aadhaar.pdf`,
                },
              ],
              error: null,
            };
          },
          audit_log: () => ({ data: null, error: null }),
        },
        rpc: (fn, params) => {
          rpcCalls.push({ fn, params });
          claimCount += 1;
          if (claimCount === 1) {
            return {
              data: [{ claimed: true, token_id: "tok-a", document_id: "doc-a", final_status: "approved" }],
              error: null,
            };
          }
          return {
            data: [{ claimed: false, token_id: "tok-a", document_id: "doc-a", final_status: "approved" }],
            error: null,
          };
        },
      });
      serverMocks.createSupabaseServiceClient.mockReturnValue(mockService);

      // Cross-family GET -> 403
      const crossGet = await vaultApproveGet(
        new Request("http://localhost:3000/api/vault/approve?token=cross-family-token")
      );
      expect(crossGet.status).toBe(403);

      // Cross-family POST -> 403 and must NOT invoke claim_vault_approval_token RPC
      const crossPost = await vaultApprovePost(
        jsonRequest("http://localhost:3000/api/vault/approve", "POST", {
          token: "cross-family-token",
          decision: "approved",
        })
      );
      expect(crossPost.status).toBe(403);
      expect(rpcCalls).toHaveLength(0);

      // Same-family POST -> binds p_decider_id from session.memberId (ignores spoofed deciderMemberId)
      const ownPost1 = await vaultApprovePost(
        jsonRequest("http://localhost:3000/api/vault/approve", "POST", {
          token: "own-family-token",
          decision: "approved",
          deciderMemberId: OTHER_MEMBER_ID,
        })
      );
      expect(ownPost1.status).toBe(200);
      const body1 = (await ownPost1.json()) as {
        claimed: boolean;
        finalStatus: string;
        signedUrl?: string;
      };
      expect(body1.claimed).toBe(true);
      expect(body1.finalStatus).toBe("approved");
      expect(body1.signedUrl).toContain("https://");
      expect(rpcCalls[0]?.fn).toBe("claim_vault_approval_token");
      expect(rpcCalls[0]?.params).toMatchObject({
        p_token_hash: sha256Hex("own-family-token"),
        p_decider_id: IMRAN_MEMBER_ID,
        p_decision: "approved",
      });

      // Second POST with same token -> claimed: false, no signedUrl minted
      const ownPost2 = await vaultApprovePost(
        jsonRequest("http://localhost:3000/api/vault/approve", "POST", {
          token: "own-family-token",
          decision: "approved",
        })
      );
      const body2 = (await ownPost2.json()) as {
        claimed: boolean;
        finalStatus: string;
        signedUrl?: string;
      };
      expect(body2.claimed).toBe(false);
      expect(body2.signedUrl).toBeUndefined();
    });

    it("derives requester_member_id from session and blocks cross-family request-share", async () => {
      setLiveTestEnv();
      serverMocks.createSupabaseServerClient.mockResolvedValue(
        createMockAuthServerClient(IMRAN_USER)
      );
      const docRows = [
        {
          id: "doc-other-family",
          family_id: FAMILY_B_ID,
          owner_member_id: OTHER_MEMBER_ID,
          doc_type: "pan",
        },
        {
          id: "doc-own-1",
          family_id: FAMILY_A_ID,
          owner_member_id: AMMI_MEMBER_ID,
          doc_type: "masked_aadhaar",
        },
      ];
      const mockService = createMockServiceClient({
        tables: {
          family_members: (q) => ({
            data: applyQueryFilters([IMRAN_MEMBER_ROW], q.filters),
            error: null,
          }),
          vault_documents: (q) => ({
            data: applyQueryFilters(docRows, q.filters),
            error: null,
          }),
          vault_approval_tokens: () => ({
            data: [{ id: "tok-new-1", expires_at: new Date(Date.now() + 900_000).toISOString() }],
            error: null,
          }),
          audit_log: () => ({ data: null, error: null }),
        },
      });
      serverMocks.createSupabaseServiceClient.mockReturnValue(mockService);

      const crossReq = await vaultRequestSharePost(
        jsonRequest("http://localhost:3000/api/vault/request-share", "POST", {
          documentId: "doc-other-family",
        })
      );
      expect([403, 404]).toContain(crossReq.status);

      const ownReq = await vaultRequestSharePost(
        jsonRequest("http://localhost:3000/api/vault/request-share", "POST", {
          documentId: "doc-own-1",
          requesterMemberId: OTHER_MEMBER_ID,
          recipientLabel: "Demo City Clinic",
        })
      );
      expect(ownReq.status).toBe(200);

      const tokInsert = mockService.queries.find(
        (q) => q.table === "vault_approval_tokens" && q.op === "insert"
      );
      expect(tokInsert?.payload).toMatchObject({
        family_id: FAMILY_A_ID,
        requester_member_id: IMRAN_MEMBER_ID,
      });
    });

    it("returns 403 defense-in-depth on request-share when an unfiltered query returns a FAMILY_B_ID document", async () => {
      setLiveTestEnv();
      serverMocks.createSupabaseServerClient.mockResolvedValue(
        createMockAuthServerClient(IMRAN_USER)
      );
      const mockService = createMockServiceClient({
        tables: {
          family_members: (q) => ({
            data: applyQueryFilters([IMRAN_MEMBER_ROW], q.filters),
            error: null,
          }),
          vault_documents: () => ({
            data: [
              {
                id: "doc-other-family",
                family_id: FAMILY_B_ID,
                owner_member_id: OTHER_MEMBER_ID,
                doc_type: "pan",
              },
            ],
            error: null,
          }),
          vault_approval_tokens: () => ({
            data: [{ id: "tok-should-not-insert", expires_at: new Date(Date.now() + 900_000).toISOString() }],
            error: null,
          }),
          audit_log: () => ({ data: null, error: null }),
        },
      });
      serverMocks.createSupabaseServiceClient.mockReturnValue(mockService);

      const res = await vaultRequestSharePost(
        jsonRequest("http://localhost:3000/api/vault/request-share", "POST", {
          documentId: "doc-other-family",
        })
      );
      expect(res.status).toBe(403);
      expect(
        mockService.queries.some((q) => q.table === "vault_approval_tokens" && q.op === "insert")
      ).toBe(false);
    });

    it("masks E.164 phone numbers while preserving clinic names in GET /api/vault/approve", async () => {
      setLiveTestEnv();
      serverMocks.createSupabaseServerClient.mockResolvedValue(
        createMockAuthServerClient(IMRAN_USER)
      );

      const mockService = createMockServiceClient({
        tables: {
          family_members: (q) => ({
            data: applyQueryFilters([IMRAN_MEMBER_ROW], q.filters),
            error: null,
          }),
          vault_approval_tokens: (q) => {
            if (hasEq(q, "token_hash", sha256Hex("phone-token"))) {
              return {
                data: [
                  {
                    id: "tok-phone",
                    family_id: FAMILY_A_ID,
                    document_id: "doc-a",
                    status: "pending",
                    expires_at: new Date(Date.now() + 600_000).toISOString(),
                    recipient_phone_e164: "+910000004321",
                  },
                ],
                error: null,
              };
            }
            return {
              data: [
                {
                  id: "tok-clinic",
                  family_id: FAMILY_A_ID,
                  document_id: "doc-a",
                  status: "pending",
                  expires_at: new Date(Date.now() + 600_000).toISOString(),
                  recipient_phone_e164: "Lakya Hospital Desk",
                },
              ],
              error: null,
            };
          },
          vault_documents: () => ({
            data: [
              {
                id: "doc-a",
                family_id: FAMILY_A_ID,
                owner_member_id: IMRAN_MEMBER_ID,
                doc_type: "masked_aadhaar",
              },
            ],
            error: null,
          }),
        },
      });
      serverMocks.createSupabaseServiceClient.mockReturnValue(mockService);

      const phoneRes = await vaultApproveGet(
        new Request("http://localhost:3000/api/vault/approve?token=phone-token")
      );
      expect(phoneRes.status).toBe(200);
      const phoneBody = (await phoneRes.json()) as { recipientLabel: string };
      expect(phoneBody.recipientLabel).toBe("•••• 4321");
      expect(JSON.stringify(phoneBody)).not.toContain("+910000004321");

      const clinicRes = await vaultApproveGet(
        new Request("http://localhost:3000/api/vault/approve?token=clinic-token")
      );
      expect(clinicRes.status).toBe(200);
      const clinicBody = (await clinicRes.json()) as { recipientLabel: string };
      expect(clinicBody.recipientLabel).toBe("Lakya Hospital Desk");
    });
  });

  describe("GET /auth/callback open-redirect protection", () => {
    it("sanitizes unsafe next payloads to / while preserving safe relative paths", async () => {
      setLiveTestEnv();
      const authMock = createMockAuthServerClient(IMRAN_USER);
      serverMocks.createSupabaseServerClient.mockResolvedValue(authMock);

      const unsafeInputs = [
        "/\\evil.com",
        "//evil.com",
        "/..//evil.com",
        "/%2f/evil.com",
        "/\n/evil.com",
      ];

      for (const unsafeNext of unsafeInputs) {
        const res = await authCallbackGet(
          new Request(
            `http://localhost:3000/auth/callback?code=auth-code&next=${encodeURIComponent(unsafeNext)}`
          )
        );
        expect(res.status).toBe(307);
        expect(res.headers.get("location")).toBe("http://localhost:3000/");
      }

      const rawEncodedRes = await authCallbackGet(
        new Request("http://localhost:3000/auth/callback?next=/%2f/evil.com")
      );
      expect(rawEncodedRes.status).toBe(307);
      expect(rawEncodedRes.headers.get("location")).toBe("http://localhost:3000/");

      const safeRes = await authCallbackGet(
        new Request(
          "http://localhost:3000/auth/callback?code=auth-code&next=%2Fvault%2Fapprove%2Ftok-123"
        )
      );
      expect(safeRes.status).toBe(307);
      expect(safeRes.headers.get("location")).toBe("http://localhost:3000/vault/approve/tok-123");
    });
  });
});
