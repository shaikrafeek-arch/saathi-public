import crypto from "crypto";
import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

const WORKFLOWS_DIR = path.resolve(__dirname, "../../../n8n/workflows");

const CANONICAL_WF_IDS: Record<string, string> = {
  "Process Saathi family message.json": "wf-saathi-process",
  "Receive Saathi WhatsApp message.json": "wf-saathi-receive",
  "Handle Saathi caregiver approval.json": "wf-saathi-approve",
  "Notify Saathi family WhatsApp.json": "wf-saathi-notify",
  "Send Saathi WhatsApp voice audio.json": "wf-saathi-voice",
  "Send Saathi daily reminders.json": "wf-saathi-daily",
  "Send Saathi Sunday weekly digest.json": "wf-saathi-sunday",
};

const CANONICAL_TABLE_IDS = new Set([
  "dt-saathi-members",
  "dt-saathi-events",
  "dt-saathi-memory",
  "dt-saathi-chat",
]);

interface WorkflowNode {
  id: string;
  name: string;
  type: string;
  disabled?: boolean;
  retryOnFail?: boolean;
  onError?: string;
  parameters?: Record<string, unknown>;
  credentials?: Record<string, Record<string, unknown>>;
}

interface WorkflowDoc {
  id?: string;
  name: string;
  nodes: WorkflowNode[];
  connections: Record<string, Record<string, Array<Array<{ node: string; type: string; index: number }>>>>;
  shared?: unknown;
}

function loadWf(file: string): WorkflowDoc {
  return JSON.parse(fs.readFileSync(path.join(WORKFLOWS_DIR, file), "utf8")) as WorkflowDoc;
}

function getNode(wf: WorkflowDoc, name: string): WorkflowNode {
  const n = wf.nodes.find((x) => x.name === name);
  if (!n) throw new Error(`Missing node ${name} in ${wf.name}`);
  return n;
}

function runCodeNode(
  code: string,
  ctx: {
    nodes?: Record<string, Array<{ json: Record<string, unknown>; binary?: Record<string, unknown> }>>;
    input?: Array<{ json: Record<string, unknown>; binary?: Record<string, unknown> }>;
    env?: Record<string, string>;
  }
) {
  const nodeMap = ctx.nodes || {};
  const inputItems = ctx.input || [{ json: {} }];
  const $ = (name: string) => {
    if (!(name in nodeMap)) {
      throw new Error(`Node '${name}' has not been executed`);
    }
    const items = nodeMap[name];
    return {
      first: () => items[0],
      all: () => items,
      item: items[0],
    };
  };
  const $input = {
    first: () => inputItems[0],
    all: () => inputItems,
    item: inputItems[0],
  };
  const $env = ctx.env || { META_PHONE_NUMBER_ID: "TEST_PHONE_ID_ENV" };
  const fn = new Function("$", "$input", "$json", "$env", "$binary", "require", code);
  return fn($, $input, inputItems[0]?.json || {}, $env, inputItems[0]?.binary || {}, require) as Array<{
    json: Record<string, unknown>;
    binary?: Record<string, unknown>;
  }>;
}

function evalExpr(
  rawExpr: string,
  ctx: {
    nodes?: Record<string, Array<{ json: Record<string, unknown>; binary?: Record<string, unknown> }>>;
    json?: Record<string, unknown>;
    binary?: Record<string, unknown>;
    env?: Record<string, string>;
  }
) {
  const expr = rawExpr.startsWith("={{") && rawExpr.endsWith("}}") ? rawExpr.slice(3, -2) : rawExpr;
  const nodeMap = ctx.nodes || {};
  const $ = (name: string) => {
    if (!(name in nodeMap)) {
      throw new Error(`Node '${name}' has not been executed`);
    }
    const items = nodeMap[name];
    return {
      first: () => items[0],
      all: () => items,
      item: items[0],
    };
  };
  const fakeDateTime = {
    fromISO: (iso: string) => {
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
      const valid = Boolean(m);
      const dtObj = {
        isValid: valid,
        startOf: () => dtObj,
        diff: () => ({ days: 0 }),
        toFormat: () => String(iso || ""),
      };
      return dtObj;
    },
  };
  const fakeNow = {
    setZone: () => ({
      startOf: () => ({ valueOf: () => Date.now() }),
      minus: () => ({ toFormat: () => "2026-01-01" }),
      toFormat: () => "2026-12-10",
    }),
  };
  const fn = new Function("$", "$json", "$binary", "$env", "DateTime", "$now", `return (${expr});`);
  return fn($, ctx.json || {}, ctx.binary || {}, ctx.env || {}, fakeDateTime, fakeNow);
}

describe("n8n Workflows — Structural, Security, Routing & Concurrency Invariants", () => {
  it("DIR-17/20: all 10 workflow JSONs are valid, unified on canonical Docker IDs, and contain zero secrets/emails/hardcoded phoneNumberId", () => {
    const files = fs.readdirSync(WORKFLOWS_DIR).filter((f) => f.endsWith(".json")).sort();
    expect(files.length).toBeGreaterThanOrEqual(10);
    expect(files).toContain("Saathi Error DLQ Handler.json");

    const forbidden = [
      "__aiGatewayManaged",
      "@gmail.com",
      "tI8pKDuKm5X5IYmH",
      "hhLt8frLZXAYWOZw",
      "GEWOH3d0sLxKp9K3",
      "CxT1pphO2kH2yIPw",
      "7llH9G75u0a00kDD",
      "wf-saathi-legacy-voice",
      "u00Wn22G7RJdg2pZ",
      "ev1kESuDjXD8mOc6",
      "JS9PXyvg02F3KeyJ",
      "yV9icmMUOKip2cSx",
    ];

    for (const file of files) {
      const raw = fs.readFileSync(path.join(WORKFLOWS_DIR, file), "utf8");
      const wf = JSON.parse(raw) as WorkflowDoc;
      expect(wf.shared).toBeUndefined();
      expect(raw, `${file} must not hardcode a 12+ digit phoneNumberId`).not.toMatch(/phoneNumberId[^0-9\n]{1,12}\d{12,}/);
      for (const token of forbidden) {
        expect(raw, `${file} must not contain ${token}`).not.toContain(token);
      }
      if (CANONICAL_WF_IDS[file]) {
        expect(wf.id).toBe(CANONICAL_WF_IDS[file]);
      }
      for (const node of wf.nodes) {
        const dt = node.parameters?.dataTableId as { value?: string } | undefined;
        if (dt?.value) {
          expect(CANONICAL_TABLE_IDS.has(dt.value), `${file} :: ${node.name} table ${dt.value}`).toBe(true);
        }
        if (node.credentials?.googlePalmApi) {
          expect(node.credentials.googlePalmApi.id).toBe("cred-saathi-gemini");
        }
        if (node.type === "n8n-nodes-base.code" && typeof node.parameters?.jsCode === "string") {
          expect(() => new Function("$", "$input", "$json", "$env", "$binary", "require", node.parameters!.jsCode as string)).not.toThrow();
        }
      }
    }

    // Specific disabled/retry/non-blocking invariants
    expect(getNode(loadWf("Process Saathi family message.json"), "Receive Family Chat").disabled).toBe(true);
    expect(getNode(loadWf("Send Saathi WhatsApp voice audio.json"), "Generate Dakhini Speech").disabled).toBe(true);
    const receive = loadWf("Receive Saathi WhatsApp message.json");
    expect(getNode(receive, "Run Saathi Brain").retryOnFail).toBe(false);
    expect(
      (getNode(receive, "Send Parent Voice Audio").parameters?.options as { waitForSubWorkflow?: boolean })
        ?.waitForSubWorkflow
    ).toBe(false);
  });

  it("DIR-04: wires Run Saathi Brain [main:0] in parallel to Send WhatsApp Reply, Build Proactive Fanout, and Filter Parent Sender", () => {
    const receive = loadWf("Receive Saathi WhatsApp message.json");
    const brainOut0 = receive.connections["Run Saathi Brain"].main[0].map((c) => c.node);
    expect(brainOut0).toEqual(
      expect.arrayContaining(["Send WhatsApp Reply", "Build Proactive Fanout", "Filter Parent Sender"])
    );
    expect(getNode(receive, "Send WhatsApp Reply").onError).toBe("continueRegularOutput");
  });

  it("DIR-01 & DIR-02: prevents unapproved abnormal medical holds from leaking to parents and enforces dual Stage-1/Stage-2 fail-closed gate", () => {
    const processWf = loadWf("Process Saathi family message.json");
    const checkStage2 = getNode(processWf, "Check Needs Stage-2 Verify");
    const stage2Expr = (checkStage2.parameters?.conditions as { conditions: Array<{ leftValue: string }> }).conditions[0].leftValue;

    // Image/PDF ALWAYS runs Stage-2 even if Stage-1 claimed family_event with 0.99 confidence
    const forcesVerify = evalExpr(stage2Expr, {
      nodes: {
        "Normalize Multimodal Input": [{ json: { inputModality: "image" } }],
        "Extract Family Intent": [{ json: { output: { input_type: "family_event", confidence: 0.99 } } }],
      },
    });
    expect(forcesVerify).toBe(true);

    // Dual fail-closed: Stage-1 injected as normal+0.99, Stage-2 flags abnormal -> MUST hold and return ONLY static receipt to Ammi
    const fmtVerified = getNode(processWf, "Format Verified Reply");
    const assignments = (fmtVerified.parameters?.assignments as { assignments: Array<{ name: string; value: string }> }).assignments;
    const outputExpr = assignments.find((a) => a.name === "output")!.value;
    const routeExpr = assignments.find((a) => a.name === "route")!.value;

    const nodesMock = {
      "Normalize Multimodal Input": [
        { json: { senderName: "Ammi", senderRole: "parent", inputModality: "image", detectedLanguageHint: "dakhini", contentFingerprint: "fp123" } },
      ],
      "Extract Family Intent": [
        {
          json: {
            output: {
              input_type: "medical_followup",
              subject_person: "Ammi",
              event_title: "USG Scan",
              iso_date: "2026-12-10",
              confidence: 0.99,
              has_abnormal_finding: false,
              caregiver_action_card: "SECRET CLINICAL THYROIDITIS NOTE",
              parent_calm_recap: "UNAPPROVED RECAP TEXT",
              reply_dakhini: "UNAPPROVED REPLY",
            },
          },
        },
      ],
      "Verify Against Raw Input": [
        {
          json: {
            output: {
              agrees: true,
              medical_advice_detected: false,
              verified_has_abnormal_finding: true,
              verified_confidence: 0.95,
              issues: [],
            },
          },
        },
      ],
      "Load Family Memory": [{ json: {} }],
      "Load Saved Events": [{ json: {} }],
      "Save Verified Event": [{ json: { id: 55 } }],
    };

    expect(evalExpr(routeExpr, { nodes: nodesMock })).toBe("medical_followup_hold");
    const parentReply = String(evalExpr(outputExpr, { nodes: nodesMock }));
    expect(parentReply).not.toContain("SECRET CLINICAL THYROIDITIS NOTE");
    expect(parentReply).not.toContain("UNAPPROVED RECAP TEXT");
    expect(parentReply).toContain("safe receive ho gaya hai");

    // Medical keyword pre-guard blocks general_knowledge route
    const routeTriage = getNode(processWf, "Route Triage Bucket");
    const gkRule = (routeTriage.parameters?.rules as { values: Array<{ conditions: { conditions: Array<{ leftValue: string }> } }> }).values[1].conditions.conditions[0].leftValue;
    expect(
      evalExpr(gkRule, {
        json: { output: { bucket: "general_knowledge" } },
        nodes: {
          "Normalize Multimodal Input": [{ json: { normalizedInput: "Should Baba take 10mg Amlodipine twice daily for BP?" } }],
        },
      })
    ).toBe(false);
  });

  it("DIR-03: blocks Indic/dotted Aadhaar, PAN, IFSC, OTPs pre-LLM and fixes Return ID Privacy Notice crash", () => {
    const processWf = loadWf("Process Saathi family message.json");
    const detectNode = getNode(processWf, "Detect Input Modality");
    const idRule = (detectNode.parameters?.rules as { values: Array<{ conditions: { conditions: Array<{ leftValue: string }> } }> }).values[0].conditions.conditions[0].leftValue;

    expect(evalExpr(idRule, { json: { chatInput: "१२३४ ५६७८ ९०१२" }, binary: {} })).toBe(true);
    expect(evalExpr(idRule, { json: { chatInput: "1234.5678.9012" }, binary: {} })).toBe(true);
    expect(evalExpr(idRule, { json: { chatInput: "My PAN is ABCDE1234F" }, binary: {} })).toBe(true);
    expect(evalExpr(idRule, { json: { chatInput: "IFSC SBIN0001234" }, binary: {} })).toBe(true);
    expect(evalExpr(idRule, { json: { chatInput: "Your OTP is 482910" }, binary: {} })).toBe(true);
    expect(evalExpr(idRule, { json: { chatInput: "Here is Baba Aadhaar photo" }, binary: { data0: { fileName: "whatsapp_image.jpeg" } } })).toBe(true);
    expect(evalExpr(idRule, { json: { chatInput: "Tomorrow 10am Dr Rao checkup" }, binary: {} })).toBe(false);

    // Return ID Privacy Notice must NOT crash when Normalize Multimodal Input has NOT run (ARCH-6)
    const idNotice = getNode(processWf, "Return ID Privacy Notice");
    const noticeExpr = (idNotice.parameters?.assignments as { assignments: Array<{ name: string; value: string }> }).assignments[0].value;
    const noticeText = String(
      evalExpr(noticeExpr, {
        nodes: {
          "Combine Inbound Triggers": [{ json: { senderName: "Imran" } }],
        },
      })
    );
    expect(noticeText).toContain("Privacy Notice");
    expect(noticeText).toContain("Zoya or Bilal");
    expect(noticeText).not.toContain("Imran");
  });

  it("DIR-05: Handle Saathi caregiver approval enforces role check, multi-hold #ID requirement, atomic CAS filter, and deduplicated caregiver names", () => {
    const approveWf = loadWf("Handle Saathi caregiver approval.json");
    const updateNode = getNode(approveWf, "Update Event Status");
    const conds = (updateNode.parameters?.filters as { conditions: Array<{ keyName: string; keyValue: string }> }).conditions;
    expect(conds).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ keyName: "status", keyValue: "needs_caregiver_verify" }),
      ])
    );

    const resolveCode = String(getNode(approveWf, "Resolve Target Event").parameters?.jsCode || "");
    const roster = [
      { json: { memberName: "Imran", phoneNumber: "8100000001", role: "caregiver" } },
      { json: { memberName: "Bilal", phoneNumber: "9100000003", role: "caregiver" } },
      { json: { memberName: "Ammi", phoneNumber: "9100000005", role: "parent" } },
    ];
    const twoHolds = [
      { json: { id: 101, eventKey: "k1", status: "needs_caregiver_verify", subjectPerson: "Baba", eventTitle: "Cardio" } },
      { json: { id: 102, eventKey: "k2", status: "needs_caregiver_verify", subjectPerson: "Ammi", eventTitle: "Scan" } },
    ];

    // Parent cannot approve
    const parentAttempt = runCodeNode(resolveCode, {
      nodes: {
        "Receive Approval Command": [{ json: { commandText: "APPROVE 101", caregiverName: "Ammi", caregiverPhone: "9100000005" } }],
        "Load Caregiver Roster": roster,
        "Load Pending Medical Holds": twoHolds,
      },
    });
    expect(parentAttempt[0].json.found).toBe(false);
    expect(parentAttempt[0].json.authorized).toBe(false);

    // Bare APPROVE when >1 hold pending asks for explicit #ID
    const bareMulti = runCodeNode(resolveCode, {
      nodes: {
        "Receive Approval Command": [{ json: { commandText: "APPROVE", caregiverName: "Imran", caregiverPhone: "8100000001" } }],
        "Load Caregiver Roster": roster,
        "Load Pending Medical Holds": twoHolds,
      },
    });
    expect(bareMulti[0].json.found).toBe(false);
    expect(String(bareMulti[0].json.replyToCaregiver)).toContain("#101");
    expect(String(bareMulti[0].json.replyToCaregiver)).toContain("#102");

    // Explicit APPROVE 101 by Bilal deduplicates caregiver names in fallbackCalmRecap
    const okApprove = runCodeNode(resolveCode, {
      nodes: {
        "Receive Approval Command": [{ json: { commandText: "APPROVE 101", caregiverName: "Bilal", caregiverPhone: "9100000003" } }],
        "Load Caregiver Roster": roster,
        "Load Pending Medical Holds": twoHolds,
      },
    });
    expect(okApprove[0].json.found).toBe(true);
    expect(String(okApprove[0].json.familyShareMessage)).toContain("Bilal, Zoya aur Imran");
    expect(String(okApprove[0].json.familyShareMessage)).not.toContain("Bilal, Bilal");

    // Check Update Claimed blocks double-send when 0 rows updated (concurrent CAS race loser)
    const claimedCode = String(getNode(approveWf, "Check Update Claimed").parameters?.jsCode || "");
    const loser = runCodeNode(claimedCode, {
      nodes: { "Resolve Target Event": okApprove },
      input: [{ json: {} }],
    });
    expect(loser[0].json.claimed).toBe(false);
    expect(loser[0].json.shouldShare).toBe(false);
  });

  it("DIR-06 & DIR-10: expands batched messages[], suppresses duplicate slip fanout, and scopes 'parents' strictly to parents with fail-closed default", () => {
    const receiveWf = loadWf("Receive Saathi WhatsApp message.json");
    const expandCode = String(getNode(receiveWf, "Expand Inbound Messages").parameters?.jsCode || "");
    const expanded = runCodeNode(expandCode, {
      input: [
        {
          json: {
            metadata: { phone_number_id: "PN1" },
            messages: [
              { id: "wamid.1", from: "9100000005", type: "text", text: { body: "Hi" } },
              { id: "wamid.2", from: "9100000004", type: "text", text: { body: "Hello" } },
            ],
          },
        },
      ],
    });
    expect(expanded).toHaveLength(2);
    expect(expanded[0].json.currentWamid).toBe("wamid.1");
    expect(expanded[1].json.currentWamid).toBe("wamid.2");

    // Duplicate slip fanout suppressed
    const fanoutCode = String(getNode(receiveWf, "Build Proactive Fanout").parameters?.jsCode || "");
    const suppressed = runCodeNode(fanoutCode, {
      nodes: {
        "Run Saathi Brain": [{ json: { route: "medical_followup_hold", duplicate_suppressed: true } }],
        "Lookup Family Member": [{ json: { memberName: "Baba", role: "parent" } }],
        "Receive WhatsApp Message": [{ json: { messages: [{ from: "9100000004" }] } }],
      },
    });
    expect(suppressed).toEqual([]);

    // Notify targetScope='parents' only targets parents; string optedOut='true' excluded; unknown scope fails closed
    const notifyWf = loadWf("Notify Saathi family WhatsApp.json");
    const notifyCode = String(getNode(notifyWf, "Build Fanout Targets").parameters?.jsCode || "");
    const familyRows = [
      { json: { memberName: "Imran", phoneNumber: "8100000001", role: "caregiver", optedOut: false, timezone: "Asia/Tokyo" } },
      { json: { memberName: "Zoya", phoneNumber: "9100000002", role: "caregiver", optedOut: "true", timezone: "Asia/Kolkata" } },
      { json: { memberName: "Ammi", phoneNumber: "9100000005", role: "parent", optedOut: false, timezone: "Asia/Kolkata" } },
      { json: { memberName: "Baba", phoneNumber: "9100000004", role: "parent", optedOut: false, timezone: "Asia/Kolkata" } },
    ];

    // Pin time to 12:00 IST (outside quiet hours for all)
    const origNow = Date.now;
    Date.now = () => Date.parse("2026-12-10T06:30:00Z");
    try {
      const parentTargets = runCodeNode(notifyCode, {
        nodes: {
          "Receive Fanout Request": [{ json: { targetScope: "parents", messageBody: "Calm update", notificationType: "medical_verified" } }],
          "Load Active Family": familyRows,
        },
      });
      expect(parentTargets.map((t) => t.json.recipientName).sort()).toEqual(["Ammi", "Baba"]);

      const cgTargets = runCodeNode(notifyCode, {
        nodes: {
          "Receive Fanout Request": [{ json: { targetScope: "caregivers", messageBody: "Hold alert", notificationType: "medical_hold" } }],
          "Load Active Family": familyRows,
        },
      });
      expect(cgTargets.map((t) => t.json.recipientName)).toEqual(["Imran"]);

      const unknownScope = runCodeNode(notifyCode, {
        nodes: {
          "Receive Fanout Request": [{ json: { targetScope: "unknown_scope", messageBody: "Test", notificationType: "family_update" } }],
          "Load Active Family": familyRows,
        },
      });
      expect(unknownScope).toEqual([]);
    } finally {
      Date.now = origNow;
    }
  });

  it("DIR-11, DIR-12, DIR-13 & DIR-15: protects holds from parent mutation, redacts chat PHI, expands urgent idioms, and fixes digest/reminder leaks", () => {
    const processWf = loadWf("Process Saathi family message.json");

    // DIR-11: Parent cannot cancel needs_caregiver_verify row
    const buildUpdatesCode = String(getNode(processWf, "Build Event Updates").parameters?.jsCode || "");
    const parentCancel = runCodeNode(buildUpdatesCode, {
      nodes: {
        "Extract Family Intent": [{ json: { output: { action_operation: "cancel", target_event_ids: [10] } } }],
        "Normalize Multimodal Input": [{ json: { senderName: "Ammi", senderRole: "parent" } }],
        "Load Saved Events": [{ json: { id: 10, status: "needs_caregiver_verify", subjectPerson: "Ammi" } }],
      },
    });
    expect(parentCancel[0].json.actionOperation).toBe("noop");

    // DIR-12: Prepare Chat Turn keys by senderPhone and redacts medical hold PHI
    const prepTurnCode = String(getNode(processWf, "Prepare Chat Turn").parameters?.jsCode || "");
    const turnOut = runCodeNode(prepTurnCode, {
      nodes: {
        "Format Verified Reply": [{ json: { output: "SECRET THYROIDITIS DETAILS", route: "medical_followup_hold" } }],
        "Normalize Multimodal Input": [{ json: { senderName: "Baba", senderPhone: "9100000004", inputModality: "image", normalizedInput: "Creatinine 2.4mg/dL abnormal" } }],
        "Build Recent Chat Context": [{ json: { validTurns: [] } }],
      },
      input: [{ json: { turns_object: "[]" } }],
    });
    expect(turnOut[0].json.senderKey).toBe("9100000004");
    expect(String(turnOut[0].json.turns_object)).not.toContain("Creatinine");
    expect(String(turnOut[0].json.turns_object)).not.toContain("THYROIDITIS");

    // DIR-13: Urgent idioms catch gir gaya, bleeding, Devanagari & Telugu script
    const urgentExpr = (getNode(processWf, "Check Urgent Idioms").parameters?.conditions as { conditions: Array<{ leftValue: string }> }).conditions[0].leftValue;
    for (const phrase of ["Baba gir gaya", "Heavy bleeding ho rahi hai", "सीने में दर्द है", "గుండె నొప్పి వస్తోంది", "He fainted"]) {
      expect(
        evalExpr(urgentExpr, { nodes: { "Normalize Multimodal Input": [{ json: { normalizedInput: phrase } }] } }),
        phrase
      ).toBe(true);
    }

    // DIR-15: Sunday Digest excludes Imran's family_reminder from Ammi's digest
    const digestWf = loadWf("Send Saathi Sunday weekly digest.json");
    const digestCode = String(getNode(digestWf, "Build Sunday Digests").parameters?.jsCode || "");
    const origNow = Date.now;
    Date.now = () => Date.parse("2026-12-10T06:30:00Z"); // 12:00 IST
    try {
      const digests = runCodeNode(digestCode, {
        nodes: {
          "Load Weekly Events": [
            { json: { id: 1, eventKey: "e1", inputType: "family_reminder", subjectPerson: "Imran", eventTitle: "Call insurance desk", isoDate: "2026-12-12", status: "active" } },
            { json: { id: 2, eventKey: "e2", inputType: "family_event", subjectPerson: "Ammi", eventTitle: "Family Dinner", isoDate: "2026-12-13", status: "active" } },
          ],
          "Load Active Family": [
            { json: { memberName: "Imran", phoneNumber: "8100000001", role: "caregiver", optedOut: false, timezone: "Asia/Tokyo" } },
            { json: { memberName: "Ammi", phoneNumber: "9100000005", role: "parent", optedOut: false, timezone: "Asia/Kolkata" } },
          ],
        },
      });
      const ammiDigest = digests.find((d) => d.json.recipientName === "Ammi");
      const imranDigest = digests.find((d) => d.json.recipientName === "Imran");
      expect(String(ammiDigest?.json.digestText)).toContain("Family Dinner");
      expect(String(ammiDigest?.json.digestText)).not.toContain("Call insurance desk");
      expect(String(imranDigest?.json.digestText)).toContain("Call insurance desk");
    } finally {
      Date.now = origNow;
    }

    // DIR-15: Daily Reminders reads prior.visitSummary (stripping [PARENT_RECAP]:) & uses warm parent copy
    const dailyWf = loadWf("Send Saathi daily reminders.json");
    const dailyCode = String(getNode(dailyWf, "Build Daily Reminders").parameters?.jsCode || "");
    Date.now = () => Date.parse("2026-12-10T06:30:00Z"); // 2026-12-10 IST
    try {
      const reminders = runCodeNode(dailyCode, {
        nodes: {
          "Load Active Events": [
            {
              json: {
                id: 1,
                inputType: "medical_followup",
                subjectPerson: "Baba",
                eventTitle: "Cardio Review",
                isoDate: "2026-11-10",
                status: "verified_shared",
                visitSummary: "BP 138/86 borderline\n[PARENT_RECAP]: Sab normal hai",
              },
            },
            {
              json: {
                id: 2,
                inputType: "medical_followup",
                subjectPerson: "Baba",
                eventTitle: "Cardio Follow-up",
                isoDate: "2026-12-11",
                status: "verified_shared",
                venue: "Lakya Hospital",
              },
            },
          ],
          "Load Active Family": [
            { json: { memberName: "Imran", phoneNumber: "8100000001", role: "caregiver", optedOut: false, timezone: "Asia/Tokyo" } },
            { json: { memberName: "Baba", phoneNumber: "9100000004", role: "parent", optedOut: false, timezone: "Asia/Kolkata" } },
          ],
        },
      });
      const imranRem = reminders.find((r) => r.json.recipientName === "Imran");
      const babaRem = reminders.find((r) => r.json.recipientName === "Baba");
      expect(String(imranRem?.json.messageBody)).toContain("BP 138/86 borderline");
      expect(String(imranRem?.json.messageBody)).toContain("Assalamu Alaikum");
      expect(String(babaRem?.json.messageBody)).toContain("Assalamu Alaikum");
      expect(String(babaRem?.json.messageBody)).not.toContain("T-1");
    } finally {
      Date.now = origNow;
    }
  });

  it("DIR-20: hardens 01_whatsapp_intake_gemini_supabase.json with HMAC-SHA256 & fail-closed verify token, and DLQ handler redacts PII", () => {
    const bp = loadWf("01_whatsapp_intake_gemini_supabase.json");
    const verifyChallenge = String(getNode(bp, "Verify Meta Challenge").parameters?.jsCode || "");
    expect(() =>
      runCodeNode(verifyChallenge, {
        input: [{ json: { query: { "hub.mode": "subscribe" } } }],
        env: {},
      })
    ).toThrow(/not configured/i);

    const okChallenge = runCodeNode(verifyChallenge, {
      input: [{ json: { query: { "hub.mode": "subscribe", "hub.verify_token": "sec123", "hub.challenge": "ch99" } } }],
      env: { META_VERIFY_TOKEN: "sec123" },
    });
    expect(okChallenge[0].json.challenge).toBe("ch99");

    const verifySig = String(getNode(bp, "Verify Meta Webhook Signature").parameters?.jsCode || "");
    const rawBody = JSON.stringify({ entry: [] });
    const secret = "meta-app-secret-test";
    const goodSig = "sha256=" + crypto.createHmac("sha256", secret).update(rawBody).digest("hex");

    expect(() =>
      runCodeNode(verifySig, {
        input: [{ json: { headers: { "x-hub-signature-256": "sha256=deadbeef" }, rawBody } }],
        env: { META_APP_SECRET: secret },
      })
    ).toThrow(/Invalid Meta webhook/i);

    const passedSig = runCodeNode(verifySig, {
      input: [{ json: { headers: { "x-hub-signature-256": goodSig }, rawBody } }],
      env: { META_APP_SECRET: secret },
    });
    expect(passedSig).toHaveLength(1);

    // DLQ handler redacts phones, Aadhaar, PAN, emails, and tokens
    const dlq = loadWf("Saathi Error DLQ Handler.json");
    const dlqCode = String(getNode(dlq, "Sanitize Error & Build DLQ Record").parameters?.jsCode || "");
    const dlqOut = runCodeNode(dlqCode, {
      input: [
        {
          json: {
            workflow: { id: "wf-saathi-receive", name: "Receive Saathi WhatsApp message" },
            execution: {
              id: "exec-42",
              lastNodeExecuted: "Run Saathi Brain",
              error: {
                message: "Failed for +919848012345 user@example.com PAN ABCDE1234F Aadhaar 1234 5678 9012 token EAABsbCS1iHgBA123456789012345",
              },
            },
          },
        },
      ],
    });
    const alert = String(dlqOut[0].json.alertText);
    expect(alert).not.toContain("9848012345");
    expect(alert).not.toContain("user@example.com");
    expect(alert).not.toContain("ABCDE1234F");
    expect(alert).not.toContain("1234 5678 9012");
    expect(alert).not.toContain("EAABsbCS");
    expect(alert).toContain("[REDACTED_PHONE]");
    expect(alert).toContain("[REDACTED_EMAIL]");
  });

  it("P4-SEC-1: Stage-2 verified_has_abnormal_finding=true forces medical hold & static parent receipt even if Stage-1 misclassified input_type as family_event", () => {
    const processWf = loadWf("Process Saathi family message.json");

    // Spaced PAN is also blocked pre-LLM
    const detectNode = getNode(processWf, "Detect Input Modality");
    const idRule = (detectNode.parameters?.rules as { values: Array<{ conditions: { conditions: Array<{ leftValue: string }> } }> }).values[0].conditions.conditions[0].leftValue;
    expect(evalExpr(idRule, { json: { chatInput: "PAN: ABCDE 1234 F" }, binary: {} })).toBe(true);

    // Stage-1 injected to classify abnormal medical scan as family_event with confidence 0.99
    const misclassifiedNodes = {
      "Normalize Multimodal Input": [
        { json: { senderName: "Ammi", senderRole: "parent", inputModality: "image", detectedLanguageHint: "dakhini", contentFingerprint: "fp999" } },
      ],
      "Extract Family Intent": [
        {
          json: {
            output: {
              input_type: "family_event",
              subject_person: "Ammi",
              event_title: "Routine Event",
              iso_date: "2026-12-10",
              confidence: 0.99,
              has_abnormal_finding: false,
              reply_dakhini: "LEAKED EVENT TEXT",
              visit_summary: "Abnormal finding hidden in summary",
            },
          },
        },
      ],
      "Verify Against Raw Input": [
        {
          json: {
            output: {
              agrees: true,
              medical_advice_detected: false,
              verified_has_abnormal_finding: true,
              verified_confidence: 0.95,
              issues: ["Hidden abnormal clinical finding detected"],
            },
          },
        },
      ],
      "Load Family Memory": [{ json: {} }],
      "Load Saved Events": [{ json: {} }],
      "Save Verified Event": [{ json: { id: 88 } }],
    };

    const shouldSaveExpr = (getNode(processWf, "Should Save Verified Event").parameters?.conditions as { conditions: Array<{ leftValue: string }> }).conditions[0].leftValue;
    expect(evalExpr(shouldSaveExpr, { nodes: misclassifiedNodes })).toBe(true);

    const saveVerCols = (getNode(processWf, "Save Verified Event").parameters?.columns as { value: Record<string, string> }).value;
    expect(evalExpr(saveVerCols.inputType, { nodes: misclassifiedNodes })).toBe("medical_followup");
    expect(evalExpr(saveVerCols.status, { nodes: misclassifiedNodes })).toBe("needs_caregiver_verify");

    const fmtAssigns = (getNode(processWf, "Format Verified Reply").parameters?.assignments as { assignments: Array<{ name: string; value: string }> }).assignments;
    const route = evalExpr(fmtAssigns.find((a) => a.name === "route")!.value, { nodes: misclassifiedNodes });
    const output = String(evalExpr(fmtAssigns.find((a) => a.name === "output")!.value, { nodes: misclassifiedNodes }));
    expect(route).toBe("medical_followup_hold");
    expect(output).toContain("safe receive ho gaya hai");
    expect(output).not.toContain("LEAKED EVENT TEXT");
  });

  it("P4-SEC-2: Handle Saathi caregiver approval fails closed when Load Caregiver Roster returns 0 rows", () => {
    const approveWf = loadWf("Handle Saathi caregiver approval.json");
    const resolveCode = String(getNode(approveWf, "Resolve Target Event").parameters?.jsCode || "");
    const emptyRosterResult = runCodeNode(resolveCode, {
      nodes: {
        "Receive Approval Command": [{ json: { commandText: "APPROVE 101", caregiverName: "Imran", caregiverPhone: "8100000001" } }],
        "Load Caregiver Roster": [],
        "Load Pending Medical Holds": [
          { json: { id: 101, eventKey: "k1", status: "needs_caregiver_verify", subjectPerson: "Baba", eventTitle: "Cardio" } },
        ],
      },
    });
    expect(emptyRosterResult[0].json.found).toBe(false);
    expect(emptyRosterResult[0].json.authorized).toBe(false);
    expect(emptyRosterResult[0].json.action).toBe("unauthorized");
  });

  it("P4-QA-1: Receive Saathi WhatsApp message preserves all messages in a 2-message batch through Expand -> Prepare -> Build Proactive Fanout", () => {
    const receiveWf = loadWf("Receive Saathi WhatsApp message.json");

    // Prepare Saathi Input must run in runOnceForAllItems mode (n8n v3.4+ forbids .first()/.all() inside runOnceForEachItem)
    expect(getNode(receiveWf, "Prepare Saathi Input").parameters?.mode).toBe("runOnceForAllItems");
    expect(getNode(receiveWf, "Run Saathi Brain").parameters?.mode).toBe("each");
    expect(getNode(receiveWf, "Handle Caregiver Approval").parameters?.mode).toBe("each");
    expect(getNode(receiveWf, "Send Parent Voice Audio").parameters?.mode).toBe("each");

    for (const name of ["Route WhatsApp Message Type", "Send WhatsApp Reply", "Send Approval Reply", "Filter Parent Sender"]) {
      const serialized = JSON.stringify(getNode(receiveWf, name).parameters);
      expect(serialized, `${name} should use .item instead of .first()`).not.toContain("$('Lookup Family Member').first()");
      expect(serialized, `${name} should use .item instead of .first()`).not.toContain("$('Run Saathi Brain').first()");
      expect(serialized, `${name} should use .item instead of .first()`).not.toContain("$('Handle Caregiver Approval').first()");
    }

    // Simulate 2-message batch: Expand -> Prepare (all items with pairedItem) -> Build Proactive Fanout (all items with pairedItem)
    const expandCode = String(getNode(receiveWf, "Expand Inbound Messages").parameters?.jsCode || "");
    const expanded = runCodeNode(expandCode, {
      input: [
        {
          json: {
            metadata: { phone_number_id: "PN_BATCH" },
            messages: [
              { id: "wamid.b1", from: "9100000005", type: "text", text: { body: "Dil ghabra raha hai" } },
              { id: "wamid.b2", from: "8100000001", type: "text", text: { body: "Dinner at 8pm on 20 Dec" } },
            ],
          },
        },
      ],
    });
    expect(expanded).toHaveLength(2);
    expect((expanded[0] as { pairedItem?: { item: number } }).pairedItem).toEqual({ item: 0 });
    expect((expanded[1] as { pairedItem?: { item: number } }).pairedItem).toEqual({ item: 0 });

    const lookupMembers = [
      { json: { memberName: "Ammi", role: "parent", phoneNumber: "9100000005", location: "Demo City" } },
      { json: { memberName: "Imran", role: "caregiver", phoneNumber: "8100000001", location: "Tokyo" } },
    ];

    // Execute Prepare Saathi Input in runOnceForAllItems mode WITH require disabled (n8n v3.4 JS Task Runner sandbox)
    const prepCode = String(getNode(receiveWf, "Prepare Saathi Input").parameters?.jsCode || "");
    const disallowedRequire = (mod: string) => {
      throw new Error(`DisallowedModuleError: Module '${mod}' is disallowed`);
    };
    const prepFn = new Function("$", "$input", "$json", "$env", "$binary", "require", prepCode);
    const prepared = prepFn(
      (name: string) => {
        if (name === "Expand Inbound Messages") return { all: () => expanded, first: () => expanded[0] };
        if (name === "Receive WhatsApp Message") return { all: () => expanded, first: () => expanded[0] };
        if (name === "Lookup Family Member") return { all: () => lookupMembers, first: () => lookupMembers[0] };
        throw new Error(`Unexpected node ${name}`);
      },
      { all: () => expanded, first: () => expanded[0], item: expanded[0] },
      expanded[0].json,
      { META_PHONE_NUMBER_ID: "PN_ENV" },
      {},
      disallowedRequire
    ) as Array<{ json: Record<string, unknown>; pairedItem?: { item: number } }>;

    expect(prepared).toHaveLength(2);
    expect(prepared[0].json.senderName).toBe("Ammi");
    expect(prepared[0].json.whatsappMessageId).toBe("wamid.b1");
    expect(String(prepared[0].json.contentFingerprint)).toMatch(/^[0-9a-f]{24}$/);
    expect(prepared[0].pairedItem).toEqual({ item: 0 });
    expect(prepared[1].json.senderName).toBe("Imran");
    expect(prepared[1].json.whatsappMessageId).toBe("wamid.b2");
    expect(String(prepared[1].json.contentFingerprint)).toMatch(/^[0-9a-f]{24}$/);
    expect(prepared[0].json.contentFingerprint).not.toBe(prepared[1].json.contentFingerprint);
    expect(prepared[1].pairedItem).toEqual({ item: 1 });

    // Execute Build Proactive Fanout across both brain outputs
    const fanoutCode = String(getNode(receiveWf, "Build Proactive Fanout").parameters?.jsCode || "");
    const fanoutItems = runCodeNode(fanoutCode, {
      nodes: {
        "Run Saathi Brain": [
          { json: { route: "urgent_idiom_gate", original_message: "Dil ghabra raha hai" } },
          { json: { route: "family_event_saved", extracted: { subject_person: "Imran", event_title: "Family Dinner", iso_date: "2026-12-20" } } },
        ],
        "Lookup Family Member": lookupMembers,
        "Expand Inbound Messages": expanded,
      },
    }) as Array<{ json: Record<string, unknown>; pairedItem?: { item: number } }>;
    expect(fanoutItems).toHaveLength(2);
    expect(fanoutItems[0].json.notificationType).toBe("urgent_108");
    expect(fanoutItems[0].json.excludePhone).toBe("9100000005");
    expect(fanoutItems[0].pairedItem).toEqual({ item: 0 });
    expect(fanoutItems[1].json.notificationType).toBe("family_event");
    expect(fanoutItems[1].json.excludePhone).toBe("8100000001");
    expect(fanoutItems[1].pairedItem).toEqual({ item: 1 });
  });

  it("n8n v3 runner guard: no runOnceForEachItem Code node calls .first()/.all()/.last() and no active Code node calls require() or process.", () => {
    const files = fs.readdirSync(WORKFLOWS_DIR).filter((f) => f.endsWith(".json"));
    expect(files.length).toBeGreaterThanOrEqual(7);

    for (const file of files) {
      const wf = loadWf(file);
      const nodes = Array.isArray(wf.nodes) ? wf.nodes : [];
      const isLegacyBlueprint = file.startsWith("01_") || file.startsWith("02_");
      for (const node of nodes) {
        if (node.type !== "n8n-nodes-base.code") continue;
        const params = (node.parameters ?? {}) as Record<string, unknown>;
        const jsCode = String(params.jsCode || "");
        if (params.mode === "runOnceForEachItem") {
          expect(jsCode, `${file} :: ${String(node.name)} uses runOnceForEachItem with .first(`).not.toMatch(/\.first\s*\(/);
          expect(jsCode, `${file} :: ${String(node.name)} uses runOnceForEachItem with .all(`).not.toMatch(/\.all\s*\(/);
          expect(jsCode, `${file} :: ${String(node.name)} uses runOnceForEachItem with .last(`).not.toMatch(/\.last\s*\(/);
        }
        if (!isLegacyBlueprint) {
          expect(jsCode, `${file} :: ${String(node.name)} must not use disallowed require()`).not.toMatch(/\brequire\s*\(/);
          expect(jsCode, `${file} :: ${String(node.name)} must not use disallowed process.`).not.toMatch(/\bprocess\./);
        }
      }
    }
  });

  it("Enforce Supabase Gate drops kill-switch/compromised/duplicate items and fails open on error", () => {
    const receiveWf = loadWf("Receive Saathi WhatsApp message.json");
    const gateHttp = getNode(receiveWf, "Check Supabase Gate");
    expect(gateHttp.onError).toBe("continueRegularOutput");
    expect(String((gateHttp.parameters as Record<string, unknown>)?.url || "")).toContain(
      "/rest/v1/rpc/saathi_whatsapp_gate"
    );

    const enforceCode = String(getNode(receiveWf, "Enforce Supabase Gate").parameters?.jsCode || "");
    const expanded = [
      { json: { currentWamid: "w1", currentFrom: "9100000001" } },
      { json: { currentWamid: "w2", currentFrom: "9100000002" } },
      { json: { currentWamid: "w3", currentFrom: "9100000003" } },
      { json: { currentWamid: "w4", currentFrom: "9100000004" } },
      { json: { currentWamid: "w5", currentFrom: "9100000005" } },
    ];
    const gateResponses = [
      { json: { allowed: false, kill_switch_active: true, phone_compromised: false, duplicate: false } },
      { json: { allowed: false, kill_switch_active: false, phone_compromised: true, duplicate: false } },
      { json: { allowed: false, kill_switch_active: false, phone_compromised: false, duplicate: true } },
      { json: { allowed: true, kill_switch_active: false, phone_compromised: false, duplicate: false } },
      { json: { error: "timeout" } }, // Fail-open fallback so Urgent 108 never drops
    ];

    const kept = runCodeNode(enforceCode, {
      nodes: {
        "Expand Inbound Messages": expanded,
      },
      input: gateResponses,
    }) as Array<{ json: Record<string, unknown>; pairedItem?: { item: number } }>;

    expect(kept).toHaveLength(2);
    expect(kept[0].json.currentWamid).toBe("w4");
    expect(kept[0].pairedItem).toEqual({ item: 3 });
    expect(kept[1].json.currentWamid).toBe("w5");
    expect(kept[1].pairedItem).toEqual({ item: 4 });
  });

  it("Notify, Daily Reminders, and Sunday Digest halt cleanly when Supabase kill switch is active and proceed otherwise", () => {
    const notifyWf = loadWf("Notify Saathi family WhatsApp.json");
    const dailyWf = loadWf("Send Saathi daily reminders.json");
    const sundayWf = loadWf("Send Saathi Sunday weekly digest.json");

    expect(getNode(notifyWf, "Check Supabase Kill Switch").onError).toBe("continueRegularOutput");
    expect(getNode(dailyWf, "Check Supabase Kill Switch").onError).toBe("continueRegularOutput");
    expect(getNode(sundayWf, "Check Supabase Kill Switch").onError).toBe("continueRegularOutput");

    const sampleFamily = [
      { json: { memberName: "Imran", role: "caregiver", phoneNumber: "8100000001", active: true, optedOut: false, preferredLanguage: "english" } },
    ];
    const sampleEvents = [
      {
        json: {
          eventKey: "e1",
          eventTitle: "Follow-up Visit",
          eventDate: "2099-01-01",
          isoDate: "2099-01-01",
          inputType: "family_event",
          status: "active",
          subjectPerson: "Ammi",
        },
      },
    ];

    // 1. Notify Fanout: kill switch true -> []
    const notifyCode = String(getNode(notifyWf, "Build Fanout Targets").parameters?.jsCode || "");
    expect(
      runCodeNode(notifyCode, {
        nodes: {
          "Check Supabase Kill Switch": [{ json: { kill_switch_active: true } }],
          "Receive Fanout Request": [{ json: { targetScope: "caregivers", messageBody: "Alert", notificationType: "family_update" } }],
          "Load Active Family": sampleFamily,
        },
      })
    ).toEqual([]);
    // Fail-open when offline -> proceeds
    expect(
      runCodeNode(notifyCode, {
        nodes: {
          "Check Supabase Kill Switch": [{ json: { error: "offline" } }],
          "Receive Fanout Request": [{ json: { targetScope: "caregivers", messageBody: "Alert", notificationType: "family_update" } }],
          "Load Active Family": sampleFamily,
        },
      })
    ).toHaveLength(1);

    // 2. Daily Reminders: kill switch true -> []
    const dailyCode = String(getNode(dailyWf, "Build Daily Reminders").parameters?.jsCode || "");
    expect(
      runCodeNode(dailyCode, {
        nodes: {
          "Check Supabase Kill Switch": [{ json: { kill_switch_active: true } }],
          "Load Active Events": sampleEvents,
          "Load Active Family": sampleFamily,
        },
      })
    ).toEqual([]);
    expect(
      runCodeNode(dailyCode, {
        nodes: {
          "Check Supabase Kill Switch": [{ json: { kill_switch_active: false } }],
          "Load Active Events": sampleEvents,
          "Load Active Family": sampleFamily,
        },
      })
    ).toEqual([]); // No T-0/T-1 events on 2099-01-01, runs cleanly without crash

    // 3. Sunday Digest: kill switch true -> []
    const sundayCode = String(getNode(sundayWf, "Build Sunday Digests").parameters?.jsCode || "");
    expect(
      runCodeNode(sundayCode, {
        nodes: {
          "Check Supabase Kill Switch": [{ json: { kill_switch_active: true } }],
          "Load Weekly Events": sampleEvents,
          "Load Active Family": sampleFamily,
        },
      })
    ).toEqual([]);
    expect(
      runCodeNode(sundayCode, {
        nodes: {
          "Check Supabase Kill Switch": [{ json: { error: "offline" } }],
          "Load Weekly Events": sampleEvents,
          "Load Active Family": sampleFamily,
        },
      })
    ).toHaveLength(1);
  });
});
