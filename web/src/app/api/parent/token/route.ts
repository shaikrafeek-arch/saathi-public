import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { CaregiverAuthError, requireCaregiverSession } from "@/lib/supabase/auth";
import { getPreviewStore, setPreviewParentTokenHash } from "@/lib/supabase/demo-data";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { generateRawApprovalToken, sha256Hex } from "@/lib/supabase/vault-crypto";
import { logAuditInsertError } from "@/lib/validation";

function resolveBaseOrigin(request: NextRequest): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim().replace(/\/$/, "");
  if (configured) return configured;
  return request.nextUrl.origin;
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireCaregiverSession();
    const rawToken = generateRawApprovalToken();
    const tokenHash = sha256Hex(rawToken);
    const nowIso = new Date().toISOString();
    const parentUrl = `${resolveBaseOrigin(request)}/parent?t=${encodeURIComponent(rawToken)}`;

    if (session.mode === "preview") {
      const store = getPreviewStore();
      setPreviewParentTokenHash(tokenHash);
      store.auditLog.unshift({
        id: `a-${randomUUID()}`,
        family_id: store.family.id,
        actor_name: session.canonicalName,
        action_type: "parent_link_rotated",
        target_table: "families",
        target_id: store.family.id,
        metadata: { rotated_at: nowIso },
        created_at: nowIso,
      });
      return NextResponse.json(
        { ok: true, token: rawToken, parentUrl, rotated_at: nowIso },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const supabase = createSupabaseServiceClient();
    const { data: updated, error } = await supabase
      .from("families")
      .update({
        parent_access_token_hash: tokenHash,
        parent_access_rotated_at: nowIso,
      })
      .eq("id", session.familyId)
      .select("id")
      .single();

    if (error || !updated) {
      if (error) console.error("[POST /api/parent/token] Rotate error:", error.message);
      return NextResponse.json(
        { error: "Could not rotate parent access link" },
        { status: error ? 500 : 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { error: auditErr } = await supabase.from("audit_log").insert({
      family_id: session.familyId,
      actor_member_id: session.memberId,
      action_type: "parent_link_rotated",
      target_table: "families",
      target_id: session.familyId,
      metadata: { rotated_at: nowIso },
    });
    logAuditInsertError("POST /api/parent/token", auditErr);

    return NextResponse.json(
      { ok: true, token: rawToken, parentUrl, rotated_at: nowIso },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof CaregiverAuthError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status, headers: { "Cache-Control": "no-store" } }
      );
    }
    console.error("[POST /api/parent/token] Unexpected error:", err);
    return NextResponse.json(
      { error: "Failed to rotate parent access link" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function DELETE() {
  try {
    const session = await requireCaregiverSession();
    const nowIso = new Date().toISOString();

    if (session.mode === "preview") {
      const store = getPreviewStore();
      setPreviewParentTokenHash(null);
      store.auditLog.unshift({
        id: `a-${randomUUID()}`,
        family_id: store.family.id,
        actor_name: session.canonicalName,
        action_type: "parent_link_revoked",
        target_table: "families",
        target_id: store.family.id,
        metadata: { revoked_at: nowIso },
        created_at: nowIso,
      });
      return NextResponse.json(
        { ok: true, revoked: true },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const supabase = createSupabaseServiceClient();
    const { data: updated, error } = await supabase
      .from("families")
      .update({
        parent_access_token_hash: null,
        parent_access_rotated_at: nowIso,
      })
      .eq("id", session.familyId)
      .select("id")
      .single();

    if (error || !updated) {
      if (error) console.error("[DELETE /api/parent/token] Revoke error:", error.message);
      return NextResponse.json(
        { error: "Could not revoke parent access link" },
        { status: error ? 500 : 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { error: auditErr } = await supabase.from("audit_log").insert({
      family_id: session.familyId,
      actor_member_id: session.memberId,
      action_type: "parent_link_revoked",
      target_table: "families",
      target_id: session.familyId,
      metadata: { revoked_at: nowIso },
    });
    logAuditInsertError("DELETE /api/parent/token", auditErr);

    return NextResponse.json(
      { ok: true, revoked: true },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof CaregiverAuthError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status, headers: { "Cache-Control": "no-store" } }
      );
    }
    console.error("[DELETE /api/parent/token] Unexpected error:", err);
    return NextResponse.json(
      { error: "Failed to revoke parent access link" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
