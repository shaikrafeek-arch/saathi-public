"use client";

import { useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Link2,
  Lock,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  ApprovalStatus,
  FamilyMemberView,
  VaultDocType,
  VaultDocumentView,
  VaultTokenView,
} from "@/lib/supabase/types";
import {
  DOC_TYPE_LABELS,
  QUICK_DOC_TYPES,
  formatFileSize,
  formatReadableDate,
} from "./dashboardTypes";

interface VaultTabProps {
  isPreview: boolean;
  vaultDocuments: VaultDocumentView[];
  pendingVaultTokens: VaultTokenView[];
  members: FamilyMemberView[];
  busyId: string | null;
  generatedLink: {
    url: string;
    expiresAt: string;
    docLabel: string;
  } | null;
  onUploadDocument: (formData: FormData) => Promise<boolean>;
  onDeleteDocument: (docId: string) => Promise<void>;
  onRequestShare: (docId: string, docLabel: string, recipientLabel: string) => Promise<void>;
}

const TOKEN_STATUS_LABELS: Record<ApprovalStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  denied: "Denied",
  expired: "Expired",
};

function formatTokenExpiryIst(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return (
    new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(parsed) + " IST"
  );
}

export function VaultTab({
  isPreview,
  vaultDocuments,
  pendingVaultTokens,
  members,
  busyId,
  generatedLink,
  onUploadDocument,
  onDeleteDocument,
  onRequestShare,
}: VaultTabProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadOwnerId, setUploadOwnerId] = useState(
    members.find((m) => m.role === "parent")?.id || members[0]?.id || ""
  );
  const [uploadDocType, setUploadDocType] = useState<VaultDocType>("masked_aadhaar");
  const [uploadMasked, setUploadMasked] = useState(true);
  const [uploadExpiry, setUploadExpiry] = useState("");
  const [shareRecipient, setShareRecipient] = useState("Clinic / Hospital Desk");
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const effectiveOwnerId =
    uploadOwnerId || members.find((m) => m.role === "parent")?.id || members[0]?.id || "";

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      setUploadFile(dropped);
      setLocalError(null);
    }
  }

  function handleDropzoneKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInputRef.current?.click();
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!uploadFile) {
      setLocalError("Select or drop a PDF or image file first.");
      return;
    }
    setLocalError(null);
    const form = new FormData();
    form.append("file", uploadFile);
    form.append("ownerMemberId", effectiveOwnerId);
    form.append("docType", uploadDocType);
    form.append("isMasked", String(uploadMasked));
    if (uploadExpiry) form.append("expiryDate", uploadExpiry);

    const ok = await onUploadDocument(form);
    if (ok) {
      setUploadFile(null);
      setUploadExpiry("");
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function copyApprovalUrl() {
    if (!generatedLink) return;
    setCopyError(null);
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(generatedLink.url);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      setCopyError("Clipboard blocked — please select and copy the link below manually.");
    }
  }

  return (
    <section className="space-y-6">
      {/* Consolidated Vault Privacy & 15-min TTL Notice */}
      <div className="flex items-start gap-3 rounded-2xl border border-[#B2E6C7] bg-[#E8F8EE] p-4 text-xs text-[#0C4F2F]">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#1B7A4A]" aria-hidden="true" />
        <p className="leading-relaxed">
          <strong className="font-semibold">Private &amp; Caregiver-Locked:</strong> Only
          caregivers can upload, delete, or approve sharing these documents. No AI can
          access them, and single-use share links expire automatically in 15 minutes.
        </p>
      </div>

      {generatedLink && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-3xl border border-[#A7E2D4] bg-[#D7F3EC] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[#0D4F45]">
                Single-Use Share Link Ready — {generatedLink.docLabel}
              </p>
              <p className="text-[11px] text-[#0D4F45]/85">
                Expires {formatTokenExpiryIst(generatedLink.expiresAt)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={copyApprovalUrl}
                className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0D625B]"
              >
                {copiedUrl ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {copiedUrl ? "Copied" : "Copy Link"}
              </button>
              <a
                href={generatedLink.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#0F766E] bg-white px-4 py-2 text-xs font-semibold text-[#0F766E] hover:bg-[#F0FDFA]"
              >
                Open
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
          {copyError && (
            <p role="alert" className="mt-2 text-xs font-medium text-[#8C1D18]">
              {copyError}
            </p>
          )}
          <p className="mt-2 truncate rounded-xl bg-white/80 px-3 py-2 font-mono text-[11px] text-[#0D4F45]">
            {generatedLink.url}
          </p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Saved Documents List */}
        <div className="space-y-3 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#181C22]">
                Saved Family Documents ({vaultDocuments.length})
              </h2>
              <p className="text-xs text-[#525B69]">
                Generate a temporary share link only when a clinic or family member needs
                one.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label
                htmlFor="vault-share-recipient"
                className="sr-only"
              >
                Share recipient label
              </label>
              <input
                id="vault-share-recipient"
                value={shareRecipient}
                onChange={(e) => setShareRecipient(e.target.value)}
                placeholder="Sharing with (e.g., Clinic Desk)"
                className="min-h-11 rounded-xl border border-[#DCE2EC] bg-white px-3 py-2 text-xs transition focus:border-[#1B7A4A] focus-visible:ring-2 focus-visible:ring-[#1B7A4A]"
              />
            </div>
          </div>

          {vaultDocuments.length === 0 ? (
            <div className="rounded-3xl border border-[#DCE2EC] bg-white p-8 text-center text-xs text-[#525B69] shadow-xs">
              No family documents stored yet.
            </div>
          ) : (
            vaultDocuments.map((doc) => {
              const docLabel = `${doc.owner_name} — ${DOC_TYPE_LABELS[doc.doc_type]}`;
              const isConfirming = confirmDeleteId === doc.id;
              return (
                <div
                  key={doc.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#DCE2EC] border-l-4 border-l-[#1B7A4A] bg-white p-4 shadow-xs"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-[#181C22]">{docLabel}</h3>
                      {doc.expiring_within_6m && (
                        <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-semibold text-[#78350F]">
                          Expiring Soon ({doc.expiry_date})
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[#525B69]">
                      {doc.is_masked
                        ? "Stored securely · Masked copy"
                        : `Added ${formatReadableDate(doc.created_at)}`}
                      {doc.expiry_date && !doc.expiring_within_6m
                        ? ` · Expires ${doc.expiry_date}`
                        : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === `share-${doc.id}` || busyId === `delete-${doc.id}`}
                      onClick={() =>
                        onRequestShare(
                          doc.id,
                          docLabel,
                          shareRecipient.trim() || "Clinic / Hospital Desk"
                        )
                      }
                      className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-[#D7F5E3] px-4 py-2 text-xs font-semibold text-[#0C4F2F] transition hover:bg-[#BEEBD0] disabled:opacity-50"
                    >
                      <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {busyId === `share-${doc.id}` ? "Creating..." : "Create Share Link"}
                    </button>

                    {isConfirming ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === `delete-${doc.id}`}
                          onClick={async () => {
                            await onDeleteDocument(doc.id);
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-11 cursor-pointer rounded-full bg-[#BA1A1A] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#991515] disabled:opacity-50"
                        >
                          {busyId === `delete-${doc.id}` ? "Deleting..." : "Confirm Delete"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-11 cursor-pointer rounded-full border border-[#DCE2EC] bg-white px-3.5 py-2 text-xs font-semibold text-[#525B69] hover:bg-[#F8FAFD]"
                        >
                          Keep
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === `delete-${doc.id}`}
                        onClick={() => setConfirmDeleteId(doc.id)}
                        aria-label={`Delete ${docLabel}`}
                        className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-[#F4C7C7] bg-[#FDECEC] px-3.5 py-2 text-xs font-semibold text-[#8C1D18] transition hover:bg-[#FADADA] disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {pendingVaultTokens.length > 0 && (
            <div className="rounded-2xl border border-[#DCE2EC] bg-white p-4">
              <h3 className="text-xs font-bold text-[#181C22]">
                Active Share Links ({pendingVaultTokens.length})
              </h3>
              <div className="mt-2 space-y-2">
                {pendingVaultTokens.map((t) => (
                  <div
                    key={t.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F8FAFD] px-3 py-2 text-xs"
                  >
                    <div>
                      <span>
                        <strong>{t.owner_name}</strong> · {DOC_TYPE_LABELS[t.doc_type]} →{" "}
                        {t.recipient_label}
                      </span>
                      <p className="mt-0.5 text-[11px] text-[#525B69]">
                        Expires {formatTokenExpiryIst(t.expires_at)}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        t.status === "approved"
                          ? "bg-[#D7F5E3] text-[#0C4F2F]"
                          : t.status === "denied"
                            ? "bg-[#FDECEC] text-[#8C1D18]"
                            : "bg-[#FEF3C7] text-[#78350F]"
                      }`}
                    >
                      {TOKEN_STATUS_LABELS[t.status] || t.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Aadhaar / PAN / Passport Uploader */}
        <form
          onSubmit={handleSubmit}
          className="h-fit rounded-3xl border border-[#B2E6C7] bg-white p-5 shadow-xs"
        >
          <h3 className="flex items-center gap-2 text-sm font-bold text-[#0C4F2F]">
            <Upload className="h-4 w-4 text-[#1B7A4A]" aria-hidden="true" />
            Upload Aadhaar, PAN, or Passport
          </h3>
          <p className="mt-1 text-[11px] text-[#525B69]">
            Choose a document type below, then drop or browse your PDF or photo.
          </p>

          {isPreview && (
            <div
              role="note"
              className="mt-3 flex items-start gap-2 rounded-2xl border border-[#FDE68A] bg-[#FEF9E7] p-3 text-[11px] text-[#78350F]"
            >
              <AlertTriangle
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B45309]"
                aria-hidden="true"
              />
              <span>
                <strong>Preview Mode:</strong> Real ID files are{" "}
                <strong>NOT</strong> uploaded or persisted to encrypted storage here.
                Submitting only simulates local metadata in browser memory.
              </span>
            </div>
          )}

          {localError && (
            <p
              role="alert"
              aria-live="polite"
              className="mt-3 rounded-xl border border-[#F4C7C7] bg-[#FDECEC] px-3 py-2 text-xs text-[#8C1D18]"
            >
              {localError}
            </p>
          )}

          <div className="mt-4 space-y-3.5 text-xs">
            <fieldset>
              <legend className="mb-1.5 block font-semibold text-[#181C22]">
                1. Choose Document Type
              </legend>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_DOC_TYPES.map((typeKey) => {
                  const selected = uploadDocType === typeKey;
                  return (
                    <button
                      key={typeKey}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setUploadDocType(typeKey);
                        setUploadMasked(typeKey === "masked_aadhaar");
                      }}
                      className={`min-h-11 cursor-pointer rounded-full border px-3.5 py-2 text-[11px] font-semibold transition ${
                        selected
                          ? "border-[#1B7A4A] bg-[#1B7A4A] text-white"
                          : "border-[#DCE2EC] bg-[#F8FAFD] text-[#525B69] hover:bg-[#E8F8EE] hover:text-[#0C4F2F]"
                      }`}
                    >
                      {DOC_TYPE_LABELS[typeKey]}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div>
              <label
                htmlFor="vault-owner-select"
                className="mb-1 block font-semibold text-[#181C22]"
              >
                2. Whose ID is this?
              </label>
              <select
                id="vault-owner-select"
                value={effectiveOwnerId}
                onChange={(e) => setUploadOwnerId(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-[#DCE2EC] bg-[#F8FAFD] px-2.5 py-2 text-sm transition focus:border-[#1B7A4A] focus:bg-white focus-visible:ring-2 focus-visible:ring-[#1B7A4A]"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.canonical_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="vault-file-input"
                className="mb-1 block font-semibold text-[#181C22]"
              >
                3. Attach PDF or Photo (max 10 MB)
              </label>
              <div
                role="button"
                tabIndex={0}
                aria-label="Attach PDF or photo (max 10 MB)"
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={handleDropzoneKeyDown}
                className={`cursor-pointer rounded-2xl border-2 border-dashed p-4 text-center transition focus-visible:ring-2 focus-visible:ring-[#1B7A4A] ${
                  dragActive
                    ? "border-[#1B7A4A] bg-[#E8F8EE]"
                    : uploadFile
                      ? "border-[#1B7A4A] bg-[#F3FBF6]"
                      : "border-[#CBD5E1] bg-[#F8FAFD] hover:border-[#1B7A4A] hover:bg-[#F3FBF6]"
                }`}
              >
                <input
                  id="vault-file-input"
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    setUploadFile(e.target.files?.[0] || null);
                    setLocalError(null);
                  }}
                  tabIndex={-1}
                  className="sr-only"
                />
                {uploadFile ? (
                  <div className="flex items-center justify-center gap-2 text-[#0C4F2F]">
                    <FileText className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <div className="min-w-0 text-left">
                      <p className="truncate text-xs font-bold">{uploadFile.name}</p>
                      <p className="text-[11px] text-[#166534]">
                        {formatFileSize(uploadFile.size)} ·{" "}
                        {isPreview ? "Ready for preview simulation" : "Ready to save"}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div>
                    <Upload className="mx-auto h-6 w-6 text-[#1B7A4A]" aria-hidden="true" />
                    <p className="mt-1.5 text-xs font-semibold text-[#181C22]">
                      Drop Aadhaar, PAN, or Passport here
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#525B69]">
                      or press Enter / click to browse (PDF, JPG, PNG, WebP)
                    </p>
                  </div>
                )}
              </div>
            </div>

            <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-[#F8FAFD] px-3 py-2 text-[11px] font-medium text-[#181C22]">
              <input
                type="checkbox"
                checked={uploadMasked}
                onChange={(e) => setUploadMasked(e.target.checked)}
                className="h-4 w-4 accent-[#1B7A4A]"
              />
              Masked Aadhaar / Redacted Copy (Recommended)
            </label>

            <div>
              <label
                htmlFor="vault-expiry-input"
                className="mb-1 block font-semibold text-[#181C22]"
              >
                Expiry Date (Optional — useful for Passports)
              </label>
              <input
                id="vault-expiry-input"
                type="date"
                value={uploadExpiry}
                onChange={(e) => setUploadExpiry(e.target.value)}
                className="min-h-11 w-full rounded-xl border border-[#DCE2EC] bg-[#F8FAFD] px-2.5 py-2 text-sm transition focus:border-[#1B7A4A] focus:bg-white focus-visible:ring-2 focus-visible:ring-[#1B7A4A]"
              />
            </div>

            <button
              type="submit"
              disabled={busyId === "vault-upload"}
              className="min-h-11 w-full cursor-pointer rounded-full bg-[#1B7A4A] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#14613A] disabled:opacity-50"
            >
              {busyId === "vault-upload"
                ? "Saving..."
                : isPreview
                  ? "Simulate Metadata Upload (Preview)"
                  : "Save Document"}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
