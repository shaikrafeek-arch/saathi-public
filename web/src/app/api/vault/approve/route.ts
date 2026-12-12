import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { CaregiverAuthError, requireCaregiverSession } from "@/lib/supabase/auth";
import { maskRecipientLabel } from "@/lib/supabase/config";
import { getPreviewStore, getPreviewTokenMap } from "@/lib/supabase/demo-data";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { sha256Hex } from "@/lib/supabase/vault-crypto";
import { logAuditInsertError } from "@/lib/validation";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  try {
    const session = await requireCaregiverSession();
    const token =
      request.headers.get("x-saathi-approval-token")?.trim() ||
      new URL(request.url).searchParams.get("token")?.trim() ||
      "";
    if (!token) {
      return NextResponse.json(
        { error: "Missing approval token" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    const tokenHash = sha256Hex(token);

    if (session.mode === "preview") {
      const entry = getPreviewTokenMap().get(tokenHash);
      if (!entry) {
        return NextResponse.json(
          { error: "Approval link not found or expired" },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }
      const isExpired = Date.parse(entry.expires_at) < Date.now();
      return NextResponse.json(
        {
          mode: "preview",
          status:
            isExpired && entry.status === "pending" ? "expired" : entry.status,
          expiresAt: entry.expires_at,
          ownerName: entry.owner_name,
          docType: entry.doc_type,
          recipientLabel: maskRecipientLabel(entry.recipient_label),
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    const supabase = createSupabaseServiceClient();
    const { data: tok, error } = await supabase
      .from("vault_approval_tokens")
      .select("id, family_id, status, expires_at, recipient_phone_e164, document_id")
      .eq("token_hash", tokenHash)
      .single();

    if (error || !tok) {
      return NextResponse.json(
        { error: "Approval link not found" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    if (tok.family_id !== session.familyId) {
      return NextResponse.json(
        { error: "Access denied for this family" },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const { data: doc } = await supabase
      .from("vault_documents")
      .select("family_id, doc_type, owner_member_id")
      .eq("id", tok.document_id)
      .single();

    if (!doc || doc.family_id !== session.familyId) {
      return NextResponse.json(
        { error: "Access denied for this family" },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    let ownerName = "Family Member";
    if (doc.owner_member_id) {
      const { data: member } = await supabase
        .from("family_members")
        .select("canonical_name")
        .eq("id", doc.owner_member_id)
        .eq("family_id", session.familyId)
        .single();
      if (member?.canonical_name) ownerName = member.canonical_name;
    }

    const expired = Date.parse(tok.expires_at) < Date.now();
    return NextResponse.json(
      {
        mode: "live",
        status: expired && tok.status === "pending" ? "expired" : tok.status,
        expiresAt: tok.expires_at,
        ownerName,
        docType: doc.doc_type || "masked_aadhaar",
        recipientLabel: maskRecipientLabel(
          tok.recipient_phone_e164,
          "Clinic / Hospital"
        ),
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
    console.error("[GET /api/vault/approve] Unexpected error:", err);
    return NextResponse.json(
      { error: "Failed to inspect approval link" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireCaregiverSession();
    const body = (await request.json().catch(() => ({}))) as {
      token?: string;
      decision?: "approved" | "denied";
    };

    const rawToken = String(body.token || "").trim();
    const decision = body.decision === "denied" ? "denied" : "approved";
    if (!rawToken) {
      return NextResponse.json(
        { error: "Missing approval token" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const tokenHash = sha256Hex(rawToken);
    const nowIso = new Date().toISOString();

    if (session.mode === "preview") {
      const store = getPreviewStore();
      const entry = getPreviewTokenMap().get(tokenHash);
      if (!entry) {
        return NextResponse.json(
          { claimed: false, finalStatus: "expired" },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }
      if (entry.status !== "pending") {
        return NextResponse.json(
          {
            claimed: false,
            finalStatus: entry.status,
          },
          { headers: NO_STORE_HEADERS }
        );
      }
      if (Date.parse(entry.expires_at) < Date.now()) {
        entry.status = "expired";
        return NextResponse.json(
          {
            claimed: false,
            finalStatus: "expired",
          },
          { headers: NO_STORE_HEADERS }
        );
      }

      entry.status = decision;
      store.pendingVaultTokens = store.pendingVaultTokens.filter(
        (t) => t.id !== entry.id
      );
      store.auditLog.unshift({
        id: `a-${randomUUID()}`,
        family_id: store.family.id,
        actor_name: `${session.canonicalName} (1-Tap Gate)`,
        action_type:
          decision === "approved"
            ? "vault_share_approved"
            : "vault_share_denied",
        target_table: "vault_approval_tokens",
        target_id: entry.id,
        metadata: {
          doc_type: entry.doc_type,
          recipient: maskRecipientLabel(entry.recipient_label),
        },
        created_at: nowIso,
      });

      return NextResponse.json(
        {
          claimed: true,
          finalStatus: decision,
          previewNote:
            decision === "approved"
              ? "Preview Mode: connect Supabase Mumbai (saathi-vault) to mint a 5-minute signed PDF download URL."
              : undefined,
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    const supabase = createSupabaseServiceClient();
    const { data: preCheckTok, error: preCheckErr } = await supabase
      .from("vault_approval_tokens")
      .select("id, family_id, document_id")
      .eq("token_hash", tokenHash)
      .single();

    if (preCheckErr || !preCheckTok) {
      return NextResponse.json(
        { claimed: false, finalStatus: "expired" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    if (preCheckTok.family_id !== session.familyId) {
      return NextResponse.json(
        { error: "Access denied for this family" },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const { data: docCheck } = await supabase
      .from("vault_documents")
      .select("id, family_id, storage_path, doc_type")
      .eq("id", preCheckTok.document_id)
      .single();

    if (!docCheck || docCheck.family_id !== session.familyId) {
      return NextResponse.json(
        { error: "Access denied for this family" },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const { data: claimRows, error: rpcErr } = await supabase.rpc(
      "claim_vault_approval_token",
      {
        p_token_hash: tokenHash,
        p_decider_id: session.memberId,
        p_decision: decision,
      }
    );

    if (rpcErr) {
      console.error("[POST /api/vault/approve] RPC error:", rpcErr.message);
      return NextResponse.json(
        { error: "Failed to process approval" },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    const result = Array.isArray(claimRows) ? claimRows[0] : claimRows;
    if (!result || !result.claimed) {
      return NextResponse.json(
        {
          claimed: false,
          finalStatus: result?.final_status || "expired",
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    let signedUrl: string | undefined;
    if (result.final_status === "approved" && docCheck.storage_path) {
      const { data: signed, error: signErr } = await supabase.storage
        .from("saathi-vault")
        .createSignedUrl(docCheck.storage_path, 300);
      if (signErr || !signed?.signedUrl) {
        console.error(
          "[POST /api/vault/approve] createSignedUrl failed:",
          signErr?.message || "missing signedUrl"
        );
        const { error: auditFailErr } = await supabase.from("audit_log").insert({
          family_id: session.familyId,
          actor_member_id: session.memberId,
          action_type: "vault_share_approved",
          target_table: "vault_approval_tokens",
          target_id: result.token_id,
          approval_token_id: result.token_id,
          metadata: {
            doc_type: docCheck.doc_type,
            signed_url_failed: true,
          },
        });
        logAuditInsertError("POST /api/vault/approve (signed-url-failed)", auditFailErr);
        return NextResponse.json(
          {
            error:
              "Approval recorded, but the 5-minute download link could not be generated. Please request a fresh approval link.",
            claimed: true,
            finalStatus: result.final_status,
          },
          { status: 502, headers: NO_STORE_HEADERS }
        );
      }
      signedUrl = signed.signedUrl;
    }

    const { error: auditErr } = await supabase.from("audit_log").insert({
      family_id: session.familyId,
      actor_member_id: session.memberId,
      action_type:
        result.final_status === "approved"
          ? "vault_share_approved"
          : "vault_share_denied",
      target_table: "vault_approval_tokens",
      target_id: result.token_id,
      approval_token_id: result.token_id,
      metadata: {
        doc_type: docCheck.doc_type,
        signed_url_ttl_seconds: result.final_status === "approved" ? 300 : 0,
      },
    });
    logAuditInsertError("POST /api/vault/approve", auditErr);

    return NextResponse.json(
      {
        claimed: true,
        finalStatus: result.final_status,
        signedUrl,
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
    console.error("[POST /api/vault/approve] Unexpected error:", err);
    return NextResponse.json(
      { error: "Failed to process approval" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
