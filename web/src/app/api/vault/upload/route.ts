import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { CaregiverAuthError, requireCaregiverSession } from "@/lib/supabase/auth";
import { isExpiringWithin6Months } from "@/lib/supabase/config";
import { getPreviewStore } from "@/lib/supabase/demo-data";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import type { VaultDocType } from "@/lib/supabase/types";
import {
  isValidIsoDate,
  isValidUuid,
  logAuditInsertError,
  verifyFileMagicBytes,
} from "@/lib/validation";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const VALID_DOC_TYPES = new Set<VaultDocType>([
  "masked_aadhaar",
  "pan",
  "passport",
  "voter_id",
  "driving_licence",
  "insurance_op_card",
  "other",
]);

function extensionForMime(mime: string, fileName: string): string {
  if (mime === "application/pdf") return "pdf";
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  const ext = fileName.split(".").pop()?.toLowerCase() || "pdf";
  return /^[a-z0-9]{2,5}$/.test(ext) ? ext : "pdf";
}

export async function POST(request: Request) {
  try {
    const session = await requireCaregiverSession();
    const formData = await request.formData();
    const file = formData.get("file");
    const ownerMemberId = String(formData.get("ownerMemberId") || "").trim();
    const docTypeRaw = String(
      formData.get("docType") || "masked_aadhaar"
    ).trim() as VaultDocType;
    const isMasked = String(formData.get("isMasked") ?? "true") !== "false";
    const expiryDateRaw = String(formData.get("expiryDate") || "").trim();

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { error: "Please attach a PDF or image file." },
        { status: 400 }
      );
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "File exceeds 10 MB Mini-Vault limit." },
        { status: 400 }
      );
    }
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      return NextResponse.json(
        {
          error:
            "Only PDF, JPEG, PNG, or WebP files are permitted in Mini-Vault.",
        },
        { status: 400 }
      );
    }
    if (!VALID_DOC_TYPES.has(docTypeRaw)) {
      return NextResponse.json(
        { error: "Invalid document type." },
        { status: 400 }
      );
    }
    if (!ownerMemberId) {
      return NextResponse.json(
        { error: "Owner family member is required." },
        { status: 400 }
      );
    }

    if (expiryDateRaw && !isValidIsoDate(expiryDateRaw)) {
      return NextResponse.json(
        { error: "Invalid expiry date format (expected YYYY-MM-DD)." },
        { status: 400 }
      );
    }
    const expiryDate = expiryDateRaw || null;

    const arrayBuf = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuf);
    if (!verifyFileMagicBytes(bytes, file.type)) {
      return NextResponse.json(
        { error: "File content does not match the declared PDF or image type." },
        { status: 400 }
      );
    }

    const ext = extensionForMime(file.type, file.name);
    const nowIso = new Date().toISOString();

    if (session.mode === "preview") {
      const store = getPreviewStore();
      const owner = store.members.find((m) => m.id === ownerMemberId);
      if (!owner && !isValidUuid(ownerMemberId)) {
        return NextResponse.json(
          { error: "Invalid owner member ID." },
          { status: 400 }
        );
      }
      const docId = `d-${randomUUID()}`;
      const storagePath = `${store.family.id}/${ownerMemberId}/${docTypeRaw}_${randomUUID()}.${ext}`;
      const newDoc = {
        id: docId,
        family_id: store.family.id,
        owner_member_id: ownerMemberId,
        owner_name: owner?.canonical_name || "Family",
        doc_type: docTypeRaw,
        is_masked: isMasked,
        storage_path: storagePath,
        expiry_date: expiryDate,
        expiring_within_6m: isExpiringWithin6Months(expiryDate),
        is_demo: false,
        created_at: nowIso,
      };
      store.vaultDocuments.unshift(newDoc);
      store.auditLog.unshift({
        id: `a-${randomUUID()}`,
        family_id: store.family.id,
        actor_name: session.canonicalName,
        action_type: "vault_document_simulated_preview",
        target_table: "vault_documents",
        target_id: docId,
        metadata: {
          doc_type: docTypeRaw,
          owner: newDoc.owner_name,
          is_masked: isMasked,
          preview_only: true,
        },
        created_at: nowIso,
      });
      return NextResponse.json(
        {
          ok: true,
          previewOnly: true,
          document: newDoc,
          message:
            "Preview mode only: metadata simulated in browser memory; real file was NOT uploaded or persisted.",
        },
        { status: 200 }
      );
    }

    if (!isValidUuid(ownerMemberId)) {
      return NextResponse.json(
        { error: "Invalid owner member ID format." },
        { status: 400 }
      );
    }

    const supabase = createSupabaseServiceClient();
    const { data: ownerRow, error: ownerErr } = await supabase
      .from("family_members")
      .select("id, family_id, canonical_name")
      .eq("id", ownerMemberId)
      .eq("family_id", session.familyId)
      .single();

    if (ownerErr || !ownerRow) {
      return NextResponse.json(
        { error: "Family member not found in your family." },
        { status: 404 }
      );
    }

    if (ownerRow.family_id !== session.familyId) {
      return NextResponse.json(
        { error: "Access denied for this family" },
        { status: 403 }
      );
    }

    const storagePath = `${session.familyId}/${ownerMemberId}/${docTypeRaw}_${randomUUID()}.${ext}`;

    const { error: uploadErr } = await supabase.storage
      .from("saathi-vault")
      .upload(storagePath, arrayBuf, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadErr) {
      console.error("[POST /api/vault/upload] Storage upload error:", uploadErr.message);
      return NextResponse.json(
        { error: "Storage upload failed" },
        { status: 500 }
      );
    }

    const { data: docRow, error: insertErr } = await supabase
      .from("vault_documents")
      .insert({
        family_id: session.familyId,
        owner_member_id: ownerMemberId,
        doc_type: docTypeRaw,
        is_masked: isMasked,
        storage_path: storagePath,
        expiry_date: expiryDate,
        is_demo: false,
      })
      .select("*")
      .single();

    if (insertErr || !docRow) {
      await supabase.storage.from("saathi-vault").remove([storagePath]);
      if (insertErr) console.error("[POST /api/vault/upload] Insert error:", insertErr.message);
      return NextResponse.json(
        { error: "Failed to save vault metadata" },
        { status: 500 }
      );
    }

    const { error: auditErr } = await supabase.from("audit_log").insert({
      family_id: session.familyId,
      actor_member_id: session.memberId,
      action_type: "vault_document_uploaded",
      target_table: "vault_documents",
      target_id: docRow.id,
      metadata: {
        doc_type: docTypeRaw,
        is_masked: isMasked,
        zero_id_numbers_in_db: true,
      },
    });
    logAuditInsertError("POST /api/vault/upload", auditErr);

    return NextResponse.json(
      {
        ok: true,
        previewOnly: false,
        document: {
          ...docRow,
          owner_name: ownerRow.canonical_name,
          expiring_within_6m: isExpiringWithin6Months(docRow.expiry_date),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof CaregiverAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[POST /api/vault/upload] Unexpected error:", err);
    return NextResponse.json(
      { error: "Failed to upload vault document" },
      { status: 500 }
    );
  }
}
