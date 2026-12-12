import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { CaregiverAuthError, requireCaregiverSession } from "@/lib/supabase/auth";
import { getPreviewStore } from "@/lib/supabase/demo-data";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { logAuditInsertError } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    const session = await requireCaregiverSession();
    const body = (await request.json().catch(() => ({}))) as {
      active?: boolean;
    };
    const active = Boolean(body.active);
    const nowIso = new Date().toISOString();

    if (session.mode === "preview") {
      const store = getPreviewStore();
      store.family.kill_switch_active = active;
      store.auditLog.unshift({
        id: `a-${randomUUID()}`,
        family_id: store.family.id,
        actor_name: session.canonicalName,
        action_type: active ? "kill_switch_activated" : "kill_switch_cleared",
        target_table: "families",
        target_id: store.family.id,
        metadata: { kill_switch_active: active },
        created_at: nowIso,
      });
      return NextResponse.json({ ok: true, kill_switch_active: active });
    }

    const supabase = createSupabaseServiceClient();
    const { data: updated, error } = await supabase
      .from("families")
      .update({ kill_switch_active: active })
      .eq("id", session.familyId)
      .select("id")
      .single();

    if (error || !updated) {
      if (error) console.error("[POST /api/family/kill-switch] Update error:", error.message);
      return NextResponse.json(
        { error: error ? "Failed to update kill switch" : "No family record found" },
        { status: error ? 500 : 404 }
      );
    }

    const { error: auditErr } = await supabase.from("audit_log").insert({
      family_id: session.familyId,
      actor_member_id: session.memberId,
      action_type: active ? "kill_switch_activated" : "kill_switch_cleared",
      target_table: "families",
      target_id: session.familyId,
      metadata: { kill_switch_active: active },
    });
    logAuditInsertError("POST /api/family/kill-switch", auditErr);

    return NextResponse.json({ ok: true, kill_switch_active: active });
  } catch (err) {
    if (err instanceof CaregiverAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[POST /api/family/kill-switch] Unexpected error:", err);
    return NextResponse.json(
      { error: "Failed to update kill switch" },
      { status: 500 }
    );
  }
}
