import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { CaregiverAuthError, requireCaregiverSession } from "@/lib/supabase/auth";
import { getPreviewStore } from "@/lib/supabase/demo-data";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { logAuditInsertError } from "@/lib/validation";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireCaregiverSession();
    const { id } = await context.params;
    const nowIso = new Date().toISOString();

    if (session.mode === "preview") {
      const store = getPreviewStore();
      const idx = store.vaultDocuments.findIndex(
        (d) => d.id === id && d.family_id === session.familyId
      );
      if (idx === -1) {
        return NextResponse.json(
          { error: "Vault document not found" },
          { status: 404 }
        );
      }

      const [removed] = store.vaultDocuments.splice(idx, 1);
      store.pendingVaultTokens = store.pendingVaultTokens.filter(
        (t) => t.document_id !== id
      );
      store.auditLog.unshift({
        id: `a-${randomUUID()}`,
        family_id: store.family.id,
        actor_name: session.canonicalName,
        action_type: "vault_delete",
        target_table: "vault_documents",
        target_id: id,
        metadata: { doc_type: removed.doc_type, owner: removed.owner_name },
        created_at: nowIso,
      });

      return NextResponse.json({ ok: true, id });
    }

    const supabase = createSupabaseServiceClient();
    const { data: doc, error: docErr } = await supabase
      .from("vault_documents")
      .select("id, family_id, storage_path, doc_type")
      .eq("id", id)
      .eq("family_id", session.familyId)
      .single();

    if (docErr || !doc) {
      return NextResponse.json(
        { error: "Vault document not found" },
        { status: 404 }
      );
    }

    if (doc.family_id !== session.familyId) {
      return NextResponse.json(
        { error: "Access denied for this family" },
        { status: 403 }
      );
    }

    // Delete DB row FIRST so a database failure never orphans or permanently destroys Storage objects
    const { error: deleteErr } = await supabase
      .from("vault_documents")
      .delete()
      .eq("id", id)
      .eq("family_id", session.familyId);

    if (deleteErr) {
      console.error("[DELETE /api/vault/[id]] DB delete error:", deleteErr.message);
      return NextResponse.json(
        { error: "Failed to delete vault document" },
        { status: 500 }
      );
    }

    if (doc.storage_path) {
      const { error: storageErr } = await supabase.storage
        .from("saathi-vault")
        .remove([doc.storage_path]);
      if (storageErr) {
        console.error(
          "[DELETE /api/vault/[id]] Storage cleanup error after DB delete:",
          storageErr.message
        );
      }
    }

    const { error: auditErr } = await supabase.from("audit_log").insert({
      family_id: session.familyId,
      actor_member_id: session.memberId,
      action_type: "vault_delete",
      target_table: "vault_documents",
      target_id: id,
      metadata: { doc_type: doc.doc_type },
    });
    logAuditInsertError("DELETE /api/vault/[id]", auditErr);

    return NextResponse.json({ ok: true, id });
  } catch (err) {
    if (err instanceof CaregiverAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[DELETE /api/vault/[id]] Unexpected error:", err);
    return NextResponse.json(
      { error: "Failed to delete vault document" },
      { status: 500 }
    );
  }
}
