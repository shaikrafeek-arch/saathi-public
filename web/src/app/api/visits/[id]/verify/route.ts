import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { CaregiverAuthError, requireCaregiverSession } from "@/lib/supabase/auth";
import { getPreviewStore } from "@/lib/supabase/demo-data";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { logAuditInsertError } from "@/lib/validation";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireCaregiverSession();
    const { id } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      decision?: string;
    };

    const decision = body.decision === "rejected" ? "rejected" : "verified";
    const nowIso = new Date().toISOString();

    if (session.mode === "preview") {
      const store = getPreviewStore();
      const visit = store.medicalVisits.find(
        (v) => v.id === id && v.family_id === session.familyId
      );
      if (!visit) {
        return NextResponse.json({ error: "Visit not found" }, { status: 404 });
      }
      if (visit.verification_status !== "pending_caregiver") {
        return NextResponse.json(
          {
            error: "This medical visit has already been decided.",
            currentStatus: visit.verification_status,
          },
          { status: 409 }
        );
      }
      visit.verification_status = decision;
      visit.verified_at = nowIso;
      visit.verified_by_member_id = session.memberId || "m-imran";
      store.auditLog.unshift({
        id: `a-${randomUUID()}`,
        family_id: store.family.id,
        actor_name: session.canonicalName,
        action_type: decision === "verified" ? "visit_verified" : "visit_rejected",
        target_table: "medical_visits",
        target_id: id,
        metadata: { patient: visit.patient_name, decision },
        created_at: nowIso,
      });
      return NextResponse.json({ ok: true, visit });
    }

    const supabase = createSupabaseServiceClient();
    const { data: visit, error } = await supabase
      .from("medical_visits")
      .update({
        verification_status: decision,
        verified_by_member_id: session.memberId,
        verified_at: nowIso,
      })
      .eq("id", id)
      .eq("family_id", session.familyId)
      .eq("verification_status", "pending_caregiver")
      .select("id, family_id, patient_member_id, verification_status, verified_at")
      .maybeSingle();

    if (error) {
      console.error("[POST /api/visits/[id]/verify] Update error:", error.message);
      return NextResponse.json(
        { error: "Failed to verify visit" },
        { status: 500 }
      );
    }

    if (!visit) {
      const { data: existing } = await supabase
        .from("medical_visits")
        .select("id, verification_status")
        .eq("id", id)
        .eq("family_id", session.familyId)
        .maybeSingle();

      if (existing) {
        return NextResponse.json(
          {
            error: "This medical visit has already been decided.",
            currentStatus: existing.verification_status,
          },
          { status: 409 }
        );
      }

      return NextResponse.json({ error: "Visit not found" }, { status: 404 });
    }

    const { error: auditErr } = await supabase.from("audit_log").insert({
      family_id: session.familyId,
      actor_member_id: session.memberId,
      action_type: decision === "verified" ? "visit_verified" : "visit_rejected",
      target_table: "medical_visits",
      target_id: visit.id,
      metadata: { decision },
    });
    logAuditInsertError("POST /api/visits/[id]/verify", auditErr);

    return NextResponse.json({ ok: true, visit });
  } catch (err) {
    if (err instanceof CaregiverAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[POST /api/visits/[id]/verify] Unexpected error:", err);
    return NextResponse.json(
      { error: "Failed to verify visit" },
      { status: 500 }
    );
  }
}
