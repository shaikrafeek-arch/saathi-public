import { NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { isServiceRoleConfigured } from "@/lib/supabase/config";
import { createMetaWhatsAppClient } from "@/lib/whatsapp/meta-client";
import {
  expandMetaWebhookMessages,
  normalizePhoneDigits,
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
  formatHealthCheckInReply,
  formatIdPrivacyNotice,
  formatSubscriptionReply,
  formatUrgent108Reply,
  parseApprovalCommand,
} from "@/lib/whatsapp/safety-gates";
import type {
  FamilyMemberRecord,
  InboundProcessingOutcome,
  MetaWebhookPayload,
  NormalizedInboundMessage,
  SaathiLanguage,
  WhatsAppGateRpcResult,
} from "@/lib/whatsapp/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const CAREGIVER_ROLES = new Set(["admin", "co_admin", "care_circle"]);

function jsonNoStore(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function last10(phone: string | null | undefined): string {
  const digits = normalizePhoneDigits(phone);
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function getCaregiverRecipients(
  members: FamilyMemberRecord[],
  excludeMemberId?: string
): FamilyMemberRecord[] {
  const now = Date.now();
  return members.filter((m) => {
    if (!CAREGIVER_ROLES.has(m.role)) return false;
    if (excludeMemberId && m.id === excludeMemberId) return false;
    if (m.opted_out || m.phone_compromised) return false;
    if (m.pause_until && Date.parse(m.pause_until) > now) return false;
    return Boolean(normalizePhoneDigits(m.phone_e164));
  });
}

function resolveParentTargets(
  members: FamilyMemberRecord[],
  patientMemberId: string
): FamilyMemberRecord[] {
  const now = Date.now();
  const isEligible = (m: FamilyMemberRecord) =>
    !m.opted_out &&
    !m.phone_compromised &&
    (!m.pause_until || Date.parse(m.pause_until) <= now) &&
    Boolean(normalizePhoneDigits(m.phone_e164));

  const specific = members.find(
    (m) => m.id === patientMemberId && m.role === "parent" && isEligible(m)
  );
  if (specific) return [specific];
  return members.filter((m) => m.role === "parent" && isEligible(m));
}

async function safeAuditLog(
  service: ReturnType<typeof createSupabaseServiceClient>,
  entry: {
    family_id: string;
    actor_member_id: string | null;
    action_type: string;
    target_table?: string;
    target_id?: string | null;
    metadata?: Record<string, unknown>;
  }
) {
  try {
    const { error } = await service.from("audit_log").insert({
      family_id: entry.family_id,
      actor_member_id: entry.actor_member_id,
      action_type: entry.action_type,
      target_table: entry.target_table ?? null,
      target_id: entry.target_id ?? null,
      metadata: entry.metadata ?? {},
    });
    if (error) {
      console.error("[WhatsApp Webhook] audit_log insert failed:", error.message);
    }
  } catch (err) {
    console.error("[WhatsApp Webhook] audit_log exception:", err);
  }
}

async function processSingleInboundMessage(
  msg: NormalizedInboundMessage,
  familyId: string,
  members: FamilyMemberRecord[],
  service: ReturnType<typeof createSupabaseServiceClient>,
  meta: ReturnType<typeof createMetaWhatsAppClient>
): Promise<InboundProcessingOutcome> {
  // 1. Atomic gate: Kill Switch + phone_compromised + concurrent wamid lock
  // Fails open ONLY on transient RPC outage so Urgent 108 never silently drops.
  try {
    const { data: gateRaw, error: gateError } = await service.rpc(
      "saathi_whatsapp_gate",
      {
        p_family_id: familyId,
        p_wamid: msg.wamid,
        p_sender_phone: msg.fromDigits,
        p_message_type: msg.messageType,
      }
    );

    if (gateError) {
      console.error("[WhatsApp Webhook] saathi_whatsapp_gate error:", gateError.message);
    } else if (gateRaw && typeof gateRaw === "object") {
      const gate = gateRaw as WhatsAppGateRpcResult;
      if (!gate.allowed) {
        if (gate.kill_switch_active) {
          return { wamid: msg.wamid, route: "blocked_kill_switch", dispatchedCount: 0 };
        }
        if (gate.phone_compromised) {
          return { wamid: msg.wamid, route: "blocked_compromised", dispatchedCount: 0 };
        }
        if (gate.duplicate) {
          return { wamid: msg.wamid, route: "duplicate_wamid", dispatchedCount: 0 };
        }
      }
    }
  } catch (err) {
    console.error("[WhatsApp Webhook] saathi_whatsapp_gate exception:", err);
  }

  // 2. Identify Ring-1 family member (unknown numbers are ignored silently)
  const senderLast10 = last10(msg.fromDigits);
  const member = members.find((m) => last10(m.phone_e164) === senderLast10);
  if (!member || member.phone_compromised) {
    return { wamid: msg.wamid, route: "unknown_sender", dispatchedCount: 0 };
  }

  const lang: SaathiLanguage = detectMessageLanguage(
    msg.combinedText,
    member.preferred_language
  );
  const allCaregiverNames = members
    .filter((m) => CAREGIVER_ROLES.has(m.role))
    .map((m) => m.canonical_name);
  const otherCaregiversText = formatCaregiverList(
    allCaregiverNames,
    member.canonical_name,
    lang
  );

  // 3. Subscription control: STOP / PAUSE / RESUME
  if (msg.messageType === "text") {
    const subCmd = detectSubscriptionCommand(msg.textBody);
    if (subCmd) {
      const patch =
        subCmd.action === "opt_out"
          ? { opted_out: true, pause_until: null }
          : subCmd.action === "pause"
            ? {
                opted_out: false,
                pause_until: new Date(
                  Date.now() + (subCmd.pauseDays ?? 7) * 86_400_000
                ).toISOString(),
              }
            : { opted_out: false, pause_until: null };

      const { error: subErr } = await service
        .from("family_members")
        .update(patch)
        .eq("id", member.id)
        .eq("family_id", familyId);

      if (subErr) {
        console.error("[WhatsApp Webhook] subscription update failed:", subErr.message);
      } else {
        await safeAuditLog(service, {
          family_id: familyId,
          actor_member_id: member.id,
          action_type: `whatsapp_${subCmd.action}`,
          target_table: "family_members",
          target_id: member.id,
          metadata: { pauseDays: subCmd.pauseDays ?? null },
        });
      }

      const sendRes = await meta.sendText({
        to: msg.fromDigits,
        body: formatSubscriptionReply(lang, subCmd),
        phoneNumberId: msg.phoneNumberId,
      });

      return {
        wamid: msg.wamid,
        route: "subscription_updated",
        dispatchedCount: sendRes.ok ? 1 : 0,
      };
    }
  }

  // 4. Caregiver Approval / Rejection (APPROVE #ID / REJECT #ID)
  if (msg.messageType === "text") {
    const approvalCmd = parseApprovalCommand(msg.textBody);
    if (approvalCmd) {
      if (!CAREGIVER_ROLES.has(member.role)) {
        const denyRes = await meta.sendText({
          to: msg.fromDigits,
          body: "Only caregivers (Zoya, Bilal, or Imran) can approve or reject medical holds.",
          phoneNumberId: msg.phoneNumberId,
        });
        return {
          wamid: msg.wamid,
          route: "caregiver_approval",
          dispatchedCount: denyRes.ok ? 1 : 0,
        };
      }

      const { data: pendingRows, error: pendingErr } = await service
        .from("medical_visits")
        .select("id, approval_code, patient_member_id, doctor_name, visit_date, dakhini_recap_script")
        .eq("family_id", familyId)
        .eq("verification_status", "pending_caregiver")
        .order("created_at", { ascending: false });

      if (pendingErr) {
        console.error("[WhatsApp Webhook] pending holds lookup failed:", pendingErr.message);
        const errRes = await meta.sendText({
          to: msg.fromDigits,
          body: "Could not load pending approvals right now. Please check the Dashboard.",
          phoneNumberId: msg.phoneNumberId,
        });
        return {
          wamid: msg.wamid,
          route: "caregiver_approval",
          dispatchedCount: errRes.ok ? 1 : 0,
        };
      }

      const holds = (pendingRows || []) as Array<{
        id: string;
        approval_code: number | null;
        patient_member_id: string;
        doctor_name: string | null;
        visit_date: string;
        dakhini_recap_script: string | null;
      }>;

      if (holds.length === 0) {
        const emptyRes = await meta.sendText({
          to: msg.fromDigits,
          body: "Koi pending medical hold abhi baaki nahi hai (or it was already approved).",
          phoneNumberId: msg.phoneNumberId,
        });
        return {
          wamid: msg.wamid,
          route: "caregiver_approval",
          dispatchedCount: emptyRes.ok ? 1 : 0,
        };
      }

      if (approvalCmd.approvalCode === null && holds.length > 1) {
        const listLines = holds
          .slice(0, 5)
          .map(
            (h) =>
              `• #${h.approval_code ?? "?"}: ${h.doctor_name || "Doctor visit"} (${h.visit_date})`
          )
          .join("\n");
        const multiRes = await meta.sendText({
          to: msg.fromDigits,
          body: `More than 1 report is waiting for approval. Reply with the exact number (e.g. APPROVE ${holds[0].approval_code ?? ""}):\n${listLines}`,
          phoneNumberId: msg.phoneNumberId,
        });
        return {
          wamid: msg.wamid,
          route: "caregiver_approval",
          dispatchedCount: multiRes.ok ? 1 : 0,
        };
      }

      const target =
        approvalCmd.approvalCode !== null
          ? holds.find((h) => Number(h.approval_code) === approvalCmd.approvalCode)
          : holds[0];

      if (!target) {
        const missRes = await meta.sendText({
          to: msg.fromDigits,
          body: `Pending hold #${approvalCmd.approvalCode} was not found (it may already be approved or rejected).`,
          phoneNumberId: msg.phoneNumberId,
        });
        return {
          wamid: msg.wamid,
          route: "caregiver_approval",
          dispatchedCount: missRes.ok ? 1 : 0,
        };
      }

      // Atomic CAS claim — prevents double approval by two concurrent caregivers
      const { data: claimed, error: casErr } = await service
        .from("medical_visits")
        .update({
          verification_status: approvalCmd.decision,
          verified_by_member_id: member.id,
          verified_at: new Date().toISOString(),
        })
        .eq("id", target.id)
        .eq("family_id", familyId)
        .eq("verification_status", "pending_caregiver")
        .select("id, approval_code, patient_member_id, dakhini_recap_script")
        .maybeSingle();

      if (casErr || !claimed) {
        const racedRes = await meta.sendText({
          to: msg.fromDigits,
          body: `Hold #${target.approval_code ?? ""} was already processed by another caregiver.`,
          phoneNumberId: msg.phoneNumberId,
        });
        return {
          wamid: msg.wamid,
          route: "caregiver_approval",
          dispatchedCount: racedRes.ok ? 1 : 0,
        };
      }

      await safeAuditLog(service, {
        family_id: familyId,
        actor_member_id: member.id,
        action_type: `whatsapp_visit_${approvalCmd.decision}`,
        target_table: "medical_visits",
        target_id: target.id,
        metadata: { approval_code: target.approval_code },
      });

      const dispatches: Array<Promise<unknown>> = [];
      if (approvalCmd.decision === "verified") {
        const parentTargets = resolveParentTargets(members, target.patient_member_id);
        const safeParentMessage =
          String(target.dakhini_recap_script || "").trim() ||
          `💛 Assalamu Alaikum — ${formatCaregiverList(allCaregiverNames, null, "dakhini")} ne aapka doctor update check kar liya hai. Sab theek hai, jab zaroorat ho aaraam se baat karenge.`;

        for (const parent of parentTargets) {
          dispatches.push(
            meta.sendText({
              to: normalizePhoneDigits(parent.phone_e164),
              body: safeParentMessage,
              phoneNumberId: msg.phoneNumberId,
            })
          );
        }

        dispatches.push(
          meta.sendText({
            to: msg.fromDigits,
            body: `✅ Approved #${target.approval_code ?? ""} & sent calm recap to ${
              parentTargets.map((p) => p.canonical_name).join(" & ") || "parents"
            }.`,
            phoneNumberId: msg.phoneNumberId,
          })
        );
      } else {
        dispatches.push(
          meta.sendText({
            to: msg.fromDigits,
            body: `🛑 Rejected hold #${target.approval_code ?? ""}. Nothing was sent to Ammi or Baba.`,
            phoneNumberId: msg.phoneNumberId,
          })
        );
      }

      const results = await Promise.allSettled(dispatches);
      const sentOk = results.filter(
        (r) => r.status === "fulfilled" && (r.value as { ok?: boolean })?.ok
      ).length;

      return {
        wamid: msg.wamid,
        route: "caregiver_approval",
        dispatchedCount: sentOk,
      };
    }
  }

  // 5. Zero-LLM Sensitive ID / OTP Gate
  const idCheck = detectSensitiveIdOrOtp(msg.combinedText, msg.filename);
  if (idCheck.blocked) {
    await safeAuditLog(service, {
      family_id: familyId,
      actor_member_id: member.id,
      action_type: "id_document_blocked",
      target_table: "inbound_events",
      metadata: {
        reasons: idCheck.reasons,
        messageType: msg.messageType,
      },
    });

    const idRes = await meta.sendText({
      to: msg.fromDigits,
      body: formatIdPrivacyNotice(lang, member.canonical_name, otherCaregiversText),
      phoneNumberId: msg.phoneNumberId,
    });

    return {
      wamid: msg.wamid,
      route: "blocked_id_or_otp",
      dispatchedCount: idRes.ok ? 1 : 0,
    };
  }

  // 6. Tier-1 Urgent 108 Safety Gate (Parallel Dispatch: reply failure never blocks caregiver alerts!)
  if (detectUrgent108(msg.combinedText)) {
    const caregivers = getCaregiverRecipients(members, member.id);
    const { error: symErr } = await service.from("symptom_mentions").insert({
      family_id: familyId,
      patient_member_id: member.id,
      verbatim_text: msg.combinedText.slice(0, 500),
      severity_tier: 1,
      alerted_at: new Date().toISOString(),
    });
    if (symErr) {
      console.error("[WhatsApp Webhook] Tier-1 symptom insert error:", symErr.message);
    }

    await safeAuditLog(service, {
      family_id: familyId,
      actor_member_id: member.id,
      action_type: "urgent_108_alert",
      target_table: "symptom_mentions",
      metadata: { caregiverCount: caregivers.length },
    });

    const urgentCalls = [
      meta.sendText({
        to: msg.fromDigits,
        body: formatUrgent108Reply(lang, member.canonical_name, otherCaregiversText),
        phoneNumberId: msg.phoneNumberId,
      }),
      ...caregivers.map((cg) =>
        meta.sendText({
          to: normalizePhoneDigits(cg.phone_e164),
          body: `🚨 URGENT ALERT from ${member.canonical_name}:\n"${msg.combinedText.slice(0, 300)}"\n\nSaathi ne 108 / emergency notice dikha diya hai. Please turant call karein!`,
          phoneNumberId: msg.phoneNumberId,
        })
      ),
    ];

    const settled = await Promise.allSettled(urgentCalls);
    const sentOk = settled.filter(
      (r) => r.status === "fulfilled" && (r.value as { ok?: boolean })?.ok
    ).length;

    return {
      wamid: msg.wamid,
      route: "urgent_108",
      dispatchedCount: sentOk,
    };
  }

  // 7. Tier-2 Calm Health Check-In Gate
  if (detectHealthCheckIn(msg.combinedText)) {
    const caregivers = getCaregiverRecipients(members, member.id);
    const { error: symErr } = await service.from("symptom_mentions").insert({
      family_id: familyId,
      patient_member_id: member.id,
      verbatim_text: msg.combinedText.slice(0, 500),
      severity_tier: 2,
      alerted_at: new Date().toISOString(),
    });
    if (symErr) {
      console.error("[WhatsApp Webhook] Tier-2 symptom insert error:", symErr.message);
    }

    await safeAuditLog(service, {
      family_id: familyId,
      actor_member_id: member.id,
      action_type: "health_checkin_alert",
      target_table: "symptom_mentions",
      metadata: { caregiverCount: caregivers.length },
    });

    const checkinCalls = [
      meta.sendText({
        to: msg.fromDigits,
        body: formatHealthCheckInReply(lang, member.canonical_name),
        phoneNumberId: msg.phoneNumberId,
      }),
      ...caregivers.map((cg) =>
        meta.sendText({
          to: normalizePhoneDigits(cg.phone_e164),
          body: `💛 *Health Check-In* from ${member.canonical_name}:\n"${msg.combinedText.slice(0, 300)}"\n\nPlease jab time mile ${member.canonical_name} ko call kar ke haal pooch lein (routine check-in — 108 emergency nahi hai).`,
          phoneNumberId: msg.phoneNumberId,
        })
      ),
    ];

    const settled = await Promise.allSettled(checkinCalls);
    const sentOk = settled.filter(
      (r) => r.status === "fulfilled" && (r.value as { ok?: boolean })?.ok
    ).length;

    return {
      wamid: msg.wamid,
      route: "health_checkin",
      dispatchedCount: sentOk,
    };
  }

  // 8. Non-gate conversational/multimodal traffic hands off to Milestone 2 AI Brain.
  // In shadow mode (default in M1), local n8n handles the reply with zero duplicate spam.
  return {
    wamid: msg.wamid,
    route: "ai_brain_pending_m2",
    dispatchedCount: 0,
  };
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const check = verifyMetaChallenge(
    url.searchParams,
    process.env.META_VERIFY_TOKEN
  );

  if (!check.ok) {
    return jsonNoStore({ error: check.error }, check.status);
  }

  return new NextResponse(check.challenge, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export async function POST(request: Request) {
  let rawBody = "";
  try {
    rawBody = await request.text();
  } catch (err) {
    console.error("[WhatsApp Webhook] Failed reading request body:", err);
    return jsonNoStore({ error: "Invalid request body" }, 400);
  }

  const sigCheck = verifyMetaSignature(
    rawBody,
    request.headers.get("x-hub-signature-256"),
    process.env.META_APP_SECRET
  );
  if (!sigCheck.ok) {
    return jsonNoStore({ error: sigCheck.error }, sigCheck.status);
  }

  let payload: MetaWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as MetaWebhookPayload;
  } catch {
    return jsonNoStore({ error: "Malformed JSON webhook payload" }, 400);
  }

  const inboundMessages = expandMetaWebhookMessages(
    payload,
    process.env.META_PHONE_NUMBER_ID || ""
  );

  if (inboundMessages.length === 0) {
    return jsonNoStore({ ok: true, processed: 0, results: [] }, 200);
  }

  const familyId = String(process.env.SAATHI_FAMILY_ID || "").trim();
  if (!familyId || !isServiceRoleConfigured()) {
    console.error("[WhatsApp Webhook] Missing SAATHI_FAMILY_ID or service role configuration");
    return jsonNoStore({ error: "Service configuration unavailable" }, 503);
  }

  const service = createSupabaseServiceClient();
  const { data: membersRaw, error: membersErr } = await service
    .from("family_members")
    .select(
      "id, family_id, canonical_name, role, phone_e164, preferred_language, opted_out, pause_until, phone_compromised"
    )
    .eq("family_id", familyId);

  if (membersErr || !membersRaw) {
    console.error("[WhatsApp Webhook] Failed loading family members:", membersErr?.message);
    return jsonNoStore({ error: "Unable to process webhook right now" }, 500);
  }

  const members = membersRaw as FamilyMemberRecord[];
  const meta = createMetaWhatsAppClient();

  const settled = await Promise.all(
    inboundMessages.map((msg) =>
      processSingleInboundMessage(msg, familyId, members, service, meta)
    )
  );

  return jsonNoStore(
    {
      ok: true,
      mode: meta.mode,
      processed: settled.length,
      results: settled,
    },
    200
  );
}
