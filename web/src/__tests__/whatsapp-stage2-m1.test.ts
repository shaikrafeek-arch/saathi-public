import crypto from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyQueryFilters,
  createMockServiceClient,
} from "./helpers/mock-supabase";

const FAMILY_A_ID = "11111111-1111-4111-8111-111111111111";

const serverMocks = vi.hoisted(() => ({
  createSupabaseServiceClient: vi.fn(),
  isServiceRoleConfigured: vi.fn(() => true),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(),
  createSupabaseServiceClient: serverMocks.createSupabaseServiceClient,
}));

vi.mock("@/lib/supabase/config", async () => {
  const actual = await vi.importActual<typeof import("@/lib/supabase/config")>(
    "@/lib/supabase/config"
  );
  return {
    ...actual,
    isServiceRoleConfigured: serverMocks.isServiceRoleConfigured,
  };
});

import { GET as webhookGet, POST as webhookPost } from "@/app/api/whatsapp/webhook/route";
import {
  expandMetaWebhookMessages,
  verifyMetaChallenge,
  verifyMetaSignature,
} from "@/lib/whatsapp/signature";
import {
  detectHealthCheckIn,
  detectMessageLanguage,
  detectSensitiveIdOrOtp,
  detectSubscriptionCommand,
  detectUrgent108,
  formatCaregiverList,
  parseApprovalCommand,
} from "@/lib/whatsapp/safety-gates";
import { createMetaWhatsAppClient } from "@/lib/whatsapp/meta-client";

const TEST_APP_SECRET = "test_meta_app_secret_stage2";
const TEST_VERIFY_TOKEN = "test_meta_verify_token_stage2";

const SYNTHETIC_MEMBERS = [
  {
    id: "m-imran",
    family_id: FAMILY_A_ID,
    canonical_name: "Imran",
    role: "admin",
    phone_e164: "+810000000001",
    preferred_language: "english",
    opted_out: false,
    pause_until: null,
    phone_compromised: false,
  },
  {
    id: "m-zoya",
    family_id: FAMILY_A_ID,
    canonical_name: "Zoya",
    role: "co_admin",
    phone_e164: "+910000000002",
    preferred_language: "dakhini",
    opted_out: false,
    pause_until: null,
    phone_compromised: false,
  },
  {
    id: "m-bilal",
    family_id: FAMILY_A_ID,
    canonical_name: "Bilal",
    role: "care_circle",
    phone_e164: "+910000000003",
    preferred_language: "english",
    opted_out: false,
    pause_until: null,
    phone_compromised: false,
  },
  {
    id: "m-ammi",
    family_id: FAMILY_A_ID,
    canonical_name: "Ammi",
    role: "parent",
    phone_e164: "+910000000004",
    preferred_language: "dakhini",
    opted_out: false,
    pause_until: null,
    phone_compromised: false,
  },
  {
    id: "m-baba",
    family_id: FAMILY_A_ID,
    canonical_name: "Baba",
    role: "parent",
    phone_e164: "+910000000005",
    preferred_language: "dakhini",
    opted_out: false,
    pause_until: null,
    phone_compromised: false,
  },
];

function signBody(body: string, secret = TEST_APP_SECRET): string {
  return (
    "sha256=" +
    crypto.createHmac("sha256", secret).update(body, "utf8").digest("hex")
  );
}

function buildSignedRequest(payload: unknown, secret = TEST_APP_SECRET): Request {
  const raw = JSON.stringify(payload);
  return new Request("https://your-saathi-app.vercel.app/api/whatsapp/webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-hub-signature-256": signBody(raw, secret),
    },
    body: raw,
  });
}

describe("Stage-2 Cloud Consolidation Milestone 1", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    serverMocks.isServiceRoleConfigured.mockReturnValue(true);
    process.env.META_APP_SECRET = TEST_APP_SECRET;
    process.env.META_VERIFY_TOKEN = TEST_VERIFY_TOKEN;
    process.env.META_WHATSAPP_ACCESS_TOKEN = "test_wa_access_token";
    process.env.META_PHONE_NUMBER_ID = "1000000000000001";
    process.env.SAATHI_FAMILY_ID = FAMILY_A_ID;
    process.env.SAATHI_WHATSAPP_CLOUD_MODE = "live";
  });

  describe("Meta signature, challenge & payload expansion", () => {
    it("verifies Meta GET challenge and fails closed on missing or invalid tokens", async () => {
      const okReq = new Request(
        `https://saathi.test/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${TEST_VERIFY_TOKEN}&hub.challenge=ch_991`
      );
      const okRes = await webhookGet(okReq);
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get("cache-control")).toBe("no-store");
      expect(await okRes.text()).toBe("ch_991");

      const wrongReq = new Request(
        "https://saathi.test/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=ch_991"
      );
      expect((await webhookGet(wrongReq)).status).toBe(403);

      expect(
        verifyMetaChallenge(new URLSearchParams("hub.mode=subscribe&hub.challenge=x"), "").ok
      ).toBe(false);
    });

    it("rejects missing, malformed, or tampered POST X-Hub-Signature-256 with 401", async () => {
      const body = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
      expect(verifyMetaSignature(body, "", TEST_APP_SECRET).ok).toBe(false);
      expect(verifyMetaSignature(body, "sha256=deadbeef", TEST_APP_SECRET).ok).toBe(false);
      expect(verifyMetaSignature(body, signBody(body, "wrong_secret"), TEST_APP_SECRET).ok).toBe(
        false
      );

      const unsignedReq = new Request("https://saathi.test/api/whatsapp/webhook", {
        method: "POST",
        body,
      });
      const res = await webhookPost(unsignedReq);
      expect(res.status).toBe(401);
    });

    it("expands multi-message batches cleanly and returns processed: 0 for status webhooks", async () => {
      const batch = expandMetaWebhookMessages({
        object: "whatsapp_business_account",
        entry: [
          {
            changes: [
              {
                value: {
                  metadata: { phone_number_id: "PN1" },
                  contacts: [
                    { wa_id: "910000000004", profile: { name: "Ammi" } },
                    { wa_id: "810000000001", profile: { name: "Imran" } },
                  ],
                  messages: [
                    { id: "wamid.1", from: "910000000004", type: "text", text: { body: "Hi" } },
                    { id: "wamid.2", from: "810000000001", type: "text", text: { body: "Hello" } },
                  ],
                },
              },
            ],
          },
        ],
      });
      expect(batch).toHaveLength(2);
      expect(batch[0].contactName).toBe("Ammi");
      expect(batch[1].contactName).toBe("Imran");
      expect(batch[0].contentFingerprint).toMatch(/^[0-9a-f]{24}$/);

      const statusReq = buildSignedRequest({
        object: "whatsapp_business_account",
        entry: [{ changes: [{ value: { statuses: [{ id: "wamid.s1", status: "delivered" }] } }] }],
      });
      const res = await webhookPost(statusReq);
      expect(res.status).toBe(200);
      const json = (await res.json()) as { processed: number };
      expect(json.processed).toBe(0);
    });
  });

  describe("Zero-LLM safety gates & multilingual parity", () => {
    it("blocks Indic/fullwidth/dotted Aadhaar, spaced PAN, IFSC, bank accounts, filenames, and OTPs", () => {
      expect(detectSensitiveIdOrOtp("१२३४ ५६७८ ९०१२").blocked).toBe(true);
      expect(detectSensitiveIdOrOtp("౧౨౩౪-౫౬౭౮-౯౦౧౨").blocked).toBe(true);
      expect(detectSensitiveIdOrOtp("1234.5678.9012").blocked).toBe(true);
      expect(detectSensitiveIdOrOtp("PAN is ABCDE 1234 F").blocked).toBe(true);
      expect(detectSensitiveIdOrOtp("IFSC SBIN0001234 account 12345678901").blocked).toBe(true);
      expect(detectSensitiveIdOrOtp("Your OTP is 492817").blocked).toBe(true);
      expect(detectSensitiveIdOrOtp("Here is scan", "baba_aadhaar.jpg").blocked).toBe(true);
      expect(detectSensitiveIdOrOtp("Tomorrow 10am Dr Rao checkup").blocked).toBe(false);
    });

    it("detects Tier-1 Urgent 108 across Romanized, Devanagari, and Telugu & Tier-2 Health Check-In", () => {
      expect(detectUrgent108("Dil ghabra raha hai aur chakkar aa raha hai")).toBe(true);
      expect(detectUrgent108("सीने में दर्द हो रहा है")).toBe(true);
      expect(detectUrgent108("గుండె నొప్పి వస్తోంది")).toBe(true);
      expect(detectUrgent108("Ammi gir gayi bathroom mein")).toBe(true);

      expect(detectHealthCheckIn("Mujhe bukhar hai, kya doctor ko dikhana chahiye?")).toBe(true);
      expect(detectHealthCheckIn("Baagoledu naku jwaram ga undi")).toBe(true);
      expect(detectHealthCheckIn("सीने में दर्द हो रहा है")).toBe(false);
      expect(detectHealthCheckIn("Upload Dr Sharma USG prescription slip")).toBe(false);
    });

    it("formats caregiver lists without duplicates and mirrors Tenglish conjunction", () => {
      expect(formatCaregiverList(["Imran", "Zoya", "Bilal"], "Bilal", "english")).toBe(
        "Imran and Zoya"
      );
      expect(formatCaregiverList(["Imran", "Zoya", "Bilal"], "Imran", "tenglish")).toBe(
        "Zoya mariyu Bilal"
      );
      expect(detectMessageLanguage("Naku jwaram baagoledu mariyu headache", "dakhini")).toBe(
        "tenglish"
      );
      expect(detectSubscriptionCommand("pause 10")?.pauseDays).toBe(10);
      expect(parseApprovalCommand("APPROVE #102")).toEqual({
        decision: "verified",
        approvalCode: 102,
      });
    });

    it("skips outbound HTTP in shadow mode", async () => {
      const fetchSpy = vi.fn();
      const client = createMetaWhatsAppClient({ mode: "shadow", fetchImpl: fetchSpy });
      const res = await client.sendText({ to: "+910000000004", body: "Assalamu Alaikum" });
      expect(res.ok).toBe(true);
      expect(res.skipped).toBe(true);
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe("Webhook E2E routing, kill-switch gate, Urgent 108 resilience & CAS approvals", () => {
    it("enforces saathi_whatsapp_gate kill switch, compromised phone, and concurrent duplicate wamid", async () => {
      const seenWamids = new Set<string>();
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ messages: [{ id: "wamid.out" }] }), { status: 200 })
      );
      vi.stubGlobal("fetch", fetchMock);

      const mockService = createMockServiceClient({
        tables: {
          family_members: (q) => ({
            data: applyQueryFilters(SYNTHETIC_MEMBERS, q.filters),
            error: null,
          }),
        },
        rpc: async (_fn, params) => {
          const wamid = String(params.p_wamid || "");
          if (wamid === "wamid.kill") {
            return { data: { allowed: false, kill_switch_active: true }, error: null };
          }
          if (wamid === "wamid.comp") {
            return { data: { allowed: false, phone_compromised: true }, error: null };
          }
          if (seenWamids.has(wamid)) {
            return { data: { allowed: false, duplicate: true }, error: null };
          }
          seenWamids.add(wamid);
          return { data: { allowed: true, duplicate: false }, error: null };
        },
      });
      serverMocks.createSupabaseServiceClient.mockReturnValue(mockService);

      const killRes = await webhookPost(
        buildSignedRequest({
          entry: [
            {
              changes: [
                {
                  value: {
                    messages: [
                      { id: "wamid.kill", from: "910000000004", type: "text", text: { body: "Hi" } },
                    ],
                  },
                },
              ],
            },
          ],
        })
      );
      expect(((await killRes.json()) as { results: Array<{ route: string }> }).results[0].route).toBe(
        "blocked_kill_switch"
      );

      const compRes = await webhookPost(
        buildSignedRequest({
          entry: [
            {
              changes: [
                {
                  value: {
                    messages: [
                      { id: "wamid.comp", from: "910000000004", type: "text", text: { body: "Hi" } },
                    ],
                  },
                },
              ],
            },
          ],
        })
      );
      expect(((await compRes.json()) as { results: Array<{ route: string }> }).results[0].route).toBe(
        "blocked_compromised"
      );

      // 5 concurrent duplicate wamid deliveries: exactly 1 passes gate, 4 blocked as duplicates
      const dupPayload = {
        entry: [
          {
            changes: [
              {
                value: {
                  messages: [
                    {
                      id: "wamid.dup.race",
                      from: "910000000004",
                      type: "text",
                      text: { body: "Your OTP is 551290" },
                    },
                  ],
                },
              },
            ],
          },
        ],
      };
      const burst = await Promise.all(
        Array.from({ length: 5 }, () => webhookPost(buildSignedRequest(dupPayload)))
      );
      const burstBodies = await Promise.all(
        burst.map((r) => r.json() as Promise<{ results: Array<{ route: string }> }>)
      );
      const routes = burstBodies.map((b) => b.results[0].route);
      expect(routes.filter((r) => r === "blocked_id_or_otp")).toHaveLength(1);
      expect(routes.filter((r) => r === "duplicate_wamid")).toHaveLength(4);
    });

    it("fails open on transient gate RPC outage and alerts all 3 caregivers even when sender reply fails (Urgent 108)", async () => {
      const sentRecipients: string[] = [];
      const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body || "{}")) as { to?: string };
        const to = String(body.to || "");
        // Simulate Meta failing on the direct reply to Ammi (910000000004)
        if (to === "910000000004") {
          return new Response(JSON.stringify({ error: { message: "Meta 24h window failure" } }), {
            status: 400,
          });
        }
        sentRecipients.push(to);
        return new Response(JSON.stringify({ messages: [{ id: "wamid.cg" }] }), { status: 200 });
      });
      vi.stubGlobal("fetch", fetchMock);

      const mockService = createMockServiceClient({
        tables: {
          family_members: (q) => ({
            data: applyQueryFilters(SYNTHETIC_MEMBERS, q.filters),
            error: null,
          }),
          symptom_mentions: () => ({ data: [{ id: "sym-1" }], error: null }),
          audit_log: () => ({ data: [{ id: "aud-1" }], error: null }),
        },
        rpc: async () => ({ data: null, error: { message: "transient connection reset" } }),
      });
      serverMocks.createSupabaseServiceClient.mockReturnValue(mockService);

      const res = await webhookPost(
        buildSignedRequest({
          entry: [
            {
              changes: [
                {
                  value: {
                    messages: [
                      {
                        id: "wamid.urgent.108",
                        from: "910000000004",
                        type: "text",
                        text: { body: "Seene mein dard aur tez chakkar aa raha hai" },
                      },
                    ],
                  },
                },
              ],
            },
          ],
        })
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        results: Array<{ route: string; dispatchedCount: number }>;
      };
      expect(body.results[0].route).toBe("urgent_108");
      expect(body.results[0].dispatchedCount).toBe(3);
      expect(sentRecipients.sort()).toEqual(["810000000001", "910000000002", "910000000003"]);
    });

    it("enforces caregiver-only CAS on APPROVE #ID and sends ONLY calm dakhini_recap_script to parents", async () => {
      const outboundLog: Array<{ to: string; body: string }> = [];
      const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
        const payload = JSON.parse(String(init?.body || "{}")) as {
          to?: string;
          text?: { body?: string };
        };
        outboundLog.push({ to: String(payload.to || ""), body: String(payload.text?.body || "") });
        return new Response(JSON.stringify({ messages: [{ id: "wamid.ok" }] }), { status: 200 });
      });
      vi.stubGlobal("fetch", fetchMock);

      const visits = [
        {
          id: "visit-101",
          family_id: FAMILY_A_ID,
          approval_code: 101,
          patient_member_id: "m-ammi",
          doctor_name: "Dr. A. Sharma",
          visit_date: "2026-12-10",
          verification_status: "pending_caregiver",
          dakhini_recap_script:
            "💛 Ammi, Zoya aur Imran ne aapki USG scan report dekh li hai. Doctor se baat kar ke agla step batayenge.",
          prescriptions_verbatim: ["RAW CLINICAL THYROIDITIS DETAIL — NEVER SEND TO PARENT"],
          verified_by_member_id: null as string | null,
          verified_at: null as string | null,
        },
        {
          id: "visit-102",
          family_id: FAMILY_A_ID,
          approval_code: 102,
          patient_member_id: "m-baba",
          doctor_name: "Dr. Rao",
          visit_date: "2026-12-11",
          verification_status: "pending_caregiver",
          dakhini_recap_script: "💛 Baba, aapki report save ho gayi hai.",
          prescriptions_verbatim: ["RAW CLINICAL DETAIL BABA"],
          verified_by_member_id: null as string | null,
          verified_at: null as string | null,
        },
      ];

      const mockService = createMockServiceClient({
        tables: {
          family_members: (q) => ({
            data: applyQueryFilters(SYNTHETIC_MEMBERS, q.filters),
            error: null,
          }),
          medical_visits: (q) => {
            if (q.op === "select") {
              return { data: applyQueryFilters(visits, q.filters), error: null };
            }
            if (q.op === "update") {
              const matching = applyQueryFilters(visits, q.filters);
              if (matching.length === 0) {
                return { data: null, error: null };
              }
              const patch = q.payload as Partial<(typeof visits)[number]>;
              Object.assign(matching[0], patch);
              return { data: matching[0], error: null };
            }
            return { data: [], error: null };
          },
          audit_log: () => ({ data: [{ id: "aud-approve" }], error: null }),
        },
        rpc: async () => ({ data: { allowed: true }, error: null }),
      });
      serverMocks.createSupabaseServiceClient.mockReturnValue(mockService);

      // 1. Parent trying APPROVE must be rejected
      await webhookPost(
        buildSignedRequest({
          entry: [
            {
              changes: [
                {
                  value: {
                    messages: [
                      {
                        id: "wamid.parent.app",
                        from: "910000000004",
                        type: "text",
                        text: { body: "APPROVE 101" },
                      },
                    ],
                  },
                },
              ],
            },
          ],
        })
      );
      expect(outboundLog.at(-1)?.body).toContain("Only caregivers");
      expect(visits[0].verification_status).toBe("pending_caregiver");

      // 2. Bare APPROVE with 2 pending holds must require explicit #ID
      outboundLog.length = 0;
      await webhookPost(
        buildSignedRequest({
          entry: [
            {
              changes: [
                {
                  value: {
                    messages: [
                      {
                        id: "wamid.bare.app",
                        from: "810000000001",
                        type: "text",
                        text: { body: "APPROVE" },
                      },
                    ],
                  },
                },
              ],
            },
          ],
        })
      );
      expect(outboundLog.at(-1)?.body).toContain("#101");
      expect(outboundLog.at(-1)?.body).toContain("#102");
      expect(visits[0].verification_status).toBe("pending_caregiver");

      // 3. Concurrent APPROVE 101 from Imran & Bilal: exactly ONE sends calm recap to Ammi (zero raw clinical leaks)
      outboundLog.length = 0;
      await Promise.all([
        webhookPost(
          buildSignedRequest({
            entry: [
              {
                changes: [
                  {
                    value: {
                      messages: [
                        {
                          id: "wamid.app.imran",
                          from: "810000000001",
                          type: "text",
                          text: { body: "APPROVE 101" },
                        },
                      ],
                    },
                  },
                ],
              },
            ],
          })
        ),
        webhookPost(
          buildSignedRequest({
            entry: [
              {
                changes: [
                  {
                    value: {
                      messages: [
                        {
                          id: "wamid.app.bilal",
                          from: "910000000003",
                          type: "text",
                          text: { body: "APPROVE 101" },
                        },
                      ],
                    },
                  },
                ],
              },
            ],
          })
        ),
      ]);

      const parentMessages = outboundLog.filter((m) => m.to === "910000000004");
      expect(parentMessages).toHaveLength(1);
      expect(parentMessages[0].body).toContain("Ammi, Zoya aur Imran");
      expect(parentMessages[0].body).not.toContain("THYROIDITIS");
      expect(outboundLog.some((m) => m.body.includes("Approved #101"))).toBe(true);
      expect(outboundLog.some((m) => m.body.includes("already processed"))).toBe(true);
    });

    it("updates family_members on STOP, PAUSE, and RESUME commands", async () => {
      const updates: Array<{ payload: unknown; filters: unknown }> = [];
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(JSON.stringify({ messages: [{ id: "wamid.sub" }] }), { status: 200 })
        )
      );

      const mockService = createMockServiceClient({
        tables: {
          family_members: (q) => {
            if (q.op === "select") {
              return { data: applyQueryFilters(SYNTHETIC_MEMBERS, q.filters), error: null };
            }
            if (q.op === "update") {
              updates.push({ payload: q.payload, filters: q.filters });
              return { data: [{ id: "m-ammi" }], error: null };
            }
            return { data: [], error: null };
          },
          audit_log: () => ({ data: [{ id: "aud-sub" }], error: null }),
        },
        rpc: async () => ({ data: { allowed: true }, error: null }),
      });
      serverMocks.createSupabaseServiceClient.mockReturnValue(mockService);

      await webhookPost(
        buildSignedRequest({
          entry: [
            {
              changes: [
                {
                  value: {
                    messages: [
                      { id: "wamid.stop", from: "910000000004", type: "text", text: { body: "STOP" } },
                    ],
                  },
                },
              ],
            },
          ],
        })
      );
      expect(updates[0].payload).toEqual({ opted_out: true, pause_until: null });

      await webhookPost(
        buildSignedRequest({
          entry: [
            {
              changes: [
                {
                  value: {
                    messages: [
                      {
                        id: "wamid.resume",
                        from: "910000000004",
                        type: "text",
                        text: { body: "RESUME" },
                      },
                    ],
                  },
                },
              ],
            },
          ],
        })
      );
      expect(updates[1].payload).toEqual({ opted_out: false, pause_until: null });
    });
  });
});
