import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { CaregiverAuthError, requireCaregiverSession } from "@/lib/supabase/auth";
import { maskRecipientLabel } from "@/lib/supabase/config";
import { getPreviewStore, getPreviewTokenMap } from "@/lib/supabase/demo-data";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { generateRawApprovalToken, sha256Hex } from "@/lib/supabase/vault-crypto";
import { logAuditInsertError } from "@/lib/validation";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  try {
    const session = await requireCaregiverSession();
    const body = (await request.json().catch(() => ({}))) as {
      documentId?: string;
      recipientLabel?: string;
    };

    const documentId = String(body.documentId || "").trim();
    const recipientLabel = String(body.recipientLabel || "Clinic / Hospital Desk")
      .trim()
      .slice(0, 120);
    const maskedRecipient = maskRecipientLabel(recipientLabel);

    if (!documentId) {
      return NextResponse.json(
        { error: "documentId is required" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const rawToken = generateRawApprovalToken();
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + FIFTEEN_MINUTES_MS).toISOString();
    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.trim() ||
      new URL(request.url).origin ||
      "http://localhost:3000";
    const approvalUrl = `${origin}/vault/approve/${rawToken}`;

    if (session.mode === "preview") {
      const store = getPreviewStore();
      const doc = store.vaultDocuments.find(
        (d) => d.id === documentId && d.family_id === session.familyId
      );
      if (!doc) {
        return NextResponse.json(
          { error: "Vault document not found" },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }
      const tokenId = `tok-${randomUUID()}`;
      const tokenMap = getPreviewTokenMap();
      tokenMap.set(tokenHash, {
        id: tokenId,
        document_id: doc.id,
        recipient_label: maskedRecipient,
        status: "pending",
        expires_at: expiresAt,
        owner_name: doc.owner_name,
        doc_type: doc.doc_type,
      });

      store.pendingVaultTokens.unshift({
        id: tokenId,
        document_id: doc.id,
        doc_type: doc.doc_type,
        owner_name: doc.owner_name,
        recipient_label: maskedRecipient,
        status: "pending",
        expires_at: expiresAt,
        created_at: new Date().toISOString(),
      });

      store.auditLog.unshift({
        id: `a-${randomUUID()}`,
        family_id: store.family.id,
        actor_name: session.canonicalName,
        action_type: "vault_share_requested",
        target_table: "vault_approval_tokens",
        target_id: tokenId,
        metadata: {
          doc_type: doc.doc_type,
          recipient: maskedRecipient,
          ttl_minutes: 15,
        },
        created_at: new Date().toISOString(),
      });

      return NextResponse.json(
        { ok: true, approvalUrl, expiresAt, tokenId },
        { headers: NO_STORE_HEADERS }
      );
    }

    const supabase = createSupabaseServiceClient();
    const { data: doc, error: docErr } = await supabase
      .from("vault_documents")
      .select("id, family_id, owner_member_id, doc_type")
      .eq("id", documentId)
      .eq("family_id", session.familyId)
      .single();

    if (docErr || !doc) {
      return NextResponse.json(
        { error: "Vault document not found" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    if (doc.family_id !== session.familyId) {
      return NextResponse.json(
        { error: "Access denied for this family" },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const requesterId = session.memberId || doc.owner_member_id;

    const { data: tokenRow, error: tokErr } = await supabase
      .from("vault_approval_tokens")
      .insert({
        family_id: session.familyId,
        document_id: doc.id,
        requester_member_id: requesterId,
        recipient_phone_e164: recipientLabel,
        token_hash: tokenHash,
        status: "pending",
        expires_at: expiresAt,
      })
      .select("id, expires_at")
      .single();

    if (tokErr || !tokenRow) {
      if (tokErr) console.error("[POST /api/vault/request-share] Insert error:", tokErr.message);
      return NextResponse.json(
        { error: "Failed to generate approval link" },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    const { error: auditErr } = await supabase.from("audit_log").insert({
      family_id: session.familyId,
      actor_member_id: session.memberId || requesterId,
      action_type: "vault_share_requested",
      target_table: "vault_approval_tokens",
      target_id: tokenRow.id,
      approval_token_id: tokenRow.id,
      metadata: {
        doc_type: doc.doc_type,
        recipient: maskedRecipient,
        ttl_minutes: 15,
      },
    });
    logAuditInsertError("POST /api/vault/request-share", auditErr);

    return NextResponse.json(
      {
        ok: true,
        approvalUrl,
        expiresAt: tokenRow.expires_at,
        tokenId: tokenRow.id,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    if (err instanceof CaregiverAuthError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status, headers: NO_STORE_HEADERS }
      );
    }
    console.error("[POST /api/vault/request-share] Unexpected error:", err);
    return NextResponse.json(
      { error: "Failed to generate approval token" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
