import { requireCaregiverSession, type CaregiverSession } from "./auth";
import {
  isExpiringWithin6Months,
  isServiceRoleConfigured,
  isSupabaseConfigured,
  maskPhoneNumber,
  maskRecipientLabel,
} from "./config";
import { getPreviewStore } from "./demo-data";
import { createSupabaseServiceClient } from "./server";
import type { CaregiverSummary, DashboardPayload } from "./types";
import { getIsoDateInTimeZone } from "../visitloop-prep";

function toCaregiverSummary(session: CaregiverSession): CaregiverSummary {
  return {
    memberId: session.memberId,
    canonicalName: session.canonicalName,
    role: session.role,
    email: session.email,
  };
}

export async function loadDashboardData(
  session?: CaregiverSession
): Promise<DashboardPayload> {
  const supabaseConfigured = isSupabaseConfigured();
  const serviceRoleConfigured = isServiceRoleConfigured();

  if (!supabaseConfigured || !serviceRoleConfigured) {
    const activePreviewSession = session ?? (await requireCaregiverSession());
    return {
      ...getPreviewStore(),
      currentCaregiver: toCaregiverSummary(activePreviewSession),
    };
  }

  const activeSession = session ?? (await requireCaregiverSession());
  const supabase = createSupabaseServiceClient();

  const { data: families, error: famErr } = await supabase
    .from("families")
    .select(
      "id, name, family_timezone, admin_timezone, kill_switch_active, created_at"
    )
    .eq("id", activeSession.familyId)
    .limit(1);

  if (famErr || !families || families.length === 0) {
    return {
      mode: "live",
      unseeded: true,
      supabaseConfigured,
      serviceRoleConfigured,
      currentCaregiver: toCaregiverSummary(activeSession),
      family: {
        id: activeSession.familyId,
        name: "Unseeded Family",
        family_timezone: "Asia/Kolkata",
        admin_timezone: "Asia/Tokyo",
        kill_switch_active: false,
        created_at: new Date().toISOString(),
      },
      members: [],
      calendarItems: [],
      medicalVisits: [],
      vaultDocuments: [],
      pendingVaultTokens: [],
      auditLog: [],
    };
  }

  const family = families[0];
  const familyId = family.id as string;
  const now = new Date();
  const nowIso = now.toISOString();
  const todayIso = getIsoDateInTimeZone(
    now,
    String(family.family_timezone || "Asia/Kolkata")
  );

  const [membersRes, calendarRes, visitsRes, vaultRes, tokensRes, auditRes] =
    await Promise.all([
      supabase
        .from("family_members")
        .select(
          "id, family_id, canonical_name, role, phone_e164, timezone, preferred_language, phonetic_aliases, opted_out, pause_until"
        )
        .eq("family_id", familyId)
        .order("canonical_name", { ascending: true }),
      supabase
        .from("calendar_items")
        .select(
          "id, family_id, subject_member_id, intent_type, event_type, title, host_or_doctor, venue, city, event_date, event_time, date_certainty, visibility, status, confidence, created_at"
        )
        .eq("family_id", familyId)
        .not("status", "in", "(cancelled,declined)")
        .or(`event_date.gte.${todayIso},event_date.is.null`)
        .order("event_date", { ascending: true, nullsFirst: false })
        .limit(50),
      supabase
        .from("medical_visits")
        .select(
          "id, family_id, patient_member_id, visit_date, doctor_name, hospital_name, prescriptions_verbatim, lab_values_verbatim, diff_summary, dakhini_recap_script, verification_status, verified_by_member_id, verified_at, created_at"
        )
        .eq("family_id", familyId)
        .order("visit_date", { ascending: false })
        .limit(30),
      supabase
        .from("vault_documents")
        .select(
          "id, family_id, owner_member_id, doc_type, is_masked, storage_path, expiry_date, is_demo, created_at"
        )
        .eq("family_id", familyId)
        .order("created_at", { ascending: false }),
      supabase
        .from("vault_approval_tokens")
        .select(
          "id, document_id, recipient_phone_e164, status, expires_at, created_at"
        )
        .eq("family_id", familyId)
        .eq("status", "pending")
        .gt("expires_at", nowIso)
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("audit_log")
        .select(
          "id, family_id, actor_member_id, action_type, target_table, target_id, metadata, created_at"
        )
        .eq("family_id", familyId)
        .order("created_at", { ascending: false })
        .limit(40),
    ]);

  const rawMembers = membersRes.data || [];
  const memberNameById = new Map<string, string>(
    rawMembers.map((m) => [m.id as string, String(m.canonical_name || "Family")])
  );

  const members = rawMembers.map((m) => ({
    id: m.id,
    family_id: m.family_id,
    canonical_name: m.canonical_name,
    role: m.role,
    masked_phone: maskPhoneNumber(m.phone_e164),
    timezone: m.timezone,
    preferred_language: m.preferred_language,
    phonetic_aliases: Array.isArray(m.phonetic_aliases) ? m.phonetic_aliases : [],
    opted_out: Boolean(m.opted_out),
    pause_until: m.pause_until ?? null,
  }));

  const calendarItems = (calendarRes.data || []).map((c) => ({
    ...c,
    subject_name: c.subject_member_id
      ? memberNameById.get(c.subject_member_id) || "Family"
      : "Family",
  }));

  const medicalVisits = (visitsRes.data || []).map((v) => ({
    ...v,
    patient_name: memberNameById.get(v.patient_member_id) || "Parent",
    prescriptions_verbatim: Array.isArray(v.prescriptions_verbatim)
      ? v.prescriptions_verbatim.map(String)
      : [],
    lab_values_verbatim: Array.isArray(v.lab_values_verbatim)
      ? v.lab_values_verbatim.map(String)
      : [],
  }));

  const vaultDocsById = new Map<
    string,
    { doc_type: string; owner_name: string }
  >();
  const vaultDocuments = (vaultRes.data || []).map((d) => {
    const ownerName = memberNameById.get(d.owner_member_id) || "Family";
    vaultDocsById.set(d.id, { doc_type: d.doc_type, owner_name: ownerName });
    return {
      ...d,
      owner_name: ownerName,
      expiring_within_6m: isExpiringWithin6Months(d.expiry_date),
    };
  });

  const pendingVaultTokens = (tokensRes.data || []).map((t) => {
    const doc = vaultDocsById.get(t.document_id);
    return {
      id: t.id,
      document_id: t.document_id,
      doc_type: (doc?.doc_type ||
        "masked_aadhaar") as DashboardPayload["vaultDocuments"][number]["doc_type"],
      owner_name: doc?.owner_name || "Family",
      recipient_label: maskRecipientLabel(
        t.recipient_phone_e164,
        "Clinic / Hospital"
      ),
      status: t.status,
      expires_at: t.expires_at,
      created_at: t.created_at,
    };
  });

  const auditLog = (auditRes.data || []).map((a) => {
    const rawMeta = ((a.metadata as Record<string, unknown>) || {});
    const sanitizedMeta: Record<string, unknown> = { ...rawMeta };
    if (typeof sanitizedMeta.recipient === "string") {
      sanitizedMeta.recipient = maskRecipientLabel(sanitizedMeta.recipient);
    }
    return {
      id: a.id,
      family_id: a.family_id,
      actor_name: a.actor_member_id
        ? memberNameById.get(a.actor_member_id) || "System"
        : "Saathi System",
      action_type: a.action_type,
      target_table: a.target_table ?? null,
      target_id: a.target_id ?? null,
      metadata: sanitizedMeta,
      created_at: a.created_at,
    };
  });

  return {
    mode: "live",
    supabaseConfigured,
    serviceRoleConfigured,
    currentCaregiver: toCaregiverSummary(activeSession),
    family,
    members,
    calendarItems,
    medicalVisits,
    vaultDocuments,
    pendingVaultTokens,
    auditLog,
  };
}
