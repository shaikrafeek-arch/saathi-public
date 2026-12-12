"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Copy,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Users,
  X,
} from "lucide-react";
import type { FamilyMemberView, FamilySummary } from "@/lib/supabase/types";
import { ROLE_LABELS, getMemberChipClasses } from "./dashboardTypes";

interface FamilyModalProps {
  open: boolean;
  family: FamilySummary;
  members: FamilyMemberView[];
  onClose: () => void;
}

export function FamilyModal({ open, family, members, onClose }: FamilyModalProps) {
  const [parentUrl, setParentUrl] = useState<string | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [revokeBusy, setRevokeBusy] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [linkStatus, setLinkStatus] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const isAnyBusy = linkBusy || revokeBusy;

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !isAnyBusy) {
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [open, isAnyBusy, onClose]);

  if (!open) return null;

  async function handleGenerateParentLink() {
    setLinkBusy(true);
    setConfirmRevoke(false);
    setLinkStatus(null);
    setLinkCopied(false);
    try {
      const res = await fetch("/api/parent/token", { method: "POST" });
      const body = (await res.json()) as { parentUrl?: string; error?: string };
      if (!res.ok || !body.parentUrl) {
        setLinkStatus({
          type: "err",
          text: body.error || "Could not create parent link.",
        });
        return;
      }
      setParentUrl(body.parentUrl);
      setLinkStatus({
        type: "ok",
        text: "New parent link created. Previous parent links have been revoked.",
      });
    } catch {
      setLinkStatus({
        type: "err",
        text: "Network error while creating parent link.",
      });
    } finally {
      setLinkBusy(false);
    }
  }

  async function handleRevokeParentLink() {
    setRevokeBusy(true);
    setLinkStatus(null);
    try {
      const res = await fetch("/api/parent/token", { method: "DELETE" });
      const body = (await res.json()) as { ok?: boolean; revoked?: boolean; error?: string };
      if (!res.ok) {
        setLinkStatus({
          type: "err",
          text: body.error || "Could not revoke parent link.",
        });
        return;
      }
      setParentUrl(null);
      setConfirmRevoke(false);
      setLinkStatus({
        type: "ok",
        text: "Parent link revoked immediately. Generate a new link whenever needed.",
      });
    } catch {
      setLinkStatus({
        type: "err",
        text: "Network error while revoking parent link.",
      });
    } finally {
      setRevokeBusy(false);
    }
  }

  async function handleCopyParentUrl() {
    if (!parentUrl) return;
    setLinkStatus(null);
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(parentUrl);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      setLinkStatus({
        type: "err",
        text: "Clipboard blocked — please select and copy the link below manually.",
      });
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="family-modal-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isAnyBusy) {
          onClose();
        }
      }}
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-[#DCE2EC] bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#DCE8FF] text-[#0B2A6B]">
              <Users className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="family-modal-heading" className="text-base font-bold text-[#181C22]">
                {family.name}
              </h2>
              <p className="text-xs text-[#525B69]">{members.length} family members</p>
            </div>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            disabled={isAnyBusy}
            onClick={onClose}
            className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full text-[#525B69] hover:bg-[#EEF3F9] disabled:opacity-50"
            aria-label="Close family modal"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-2.5">
          {members.map((m) => {
            const style = getMemberChipClasses(m.role);
            return (
              <div
                key={m.id}
                className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 ${style.pill}`}
              >
                <div className="flex items-center gap-2.5">
                  <span className={`h-2.5 w-2.5 rounded-full ${style.dot}`} aria-hidden="true" />
                  <div>
                    <p className="text-sm font-bold">{m.canonical_name}</p>
                    <p className="text-[11px] opacity-80">
                      {ROLE_LABELS[m.role] || m.role}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-xs opacity-75">{m.masked_phone}</span>
              </div>
            );
          })}
        </div>

        <div className="mt-4 space-y-2.5 rounded-2xl border border-[#DCE2EC] bg-[#F8FAFC] p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 shrink-0 text-[#0B5D75]" aria-hidden="true" />
              <div>
                <h3 className="text-xs font-bold text-[#181C22]">
                  Parent Home-Screen App (Ammi &amp; Baba)
                </h3>
                <p className="text-[11px] text-[#525B69]">
                  Zero-login 1-tap PWA link. Hides Surprise Mode, Vault docs &amp; unverified
                  notes.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isAnyBusy}
              onClick={handleGenerateParentLink}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-[#0B5D75] px-4 py-2 text-xs font-semibold text-white hover:bg-[#08475A] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${linkBusy ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              {parentUrl ? "Rotate / New Link" : "Generate Parent Link"}
            </button>

            {confirmRevoke ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isAnyBusy}
                  onClick={handleRevokeParentLink}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-[#BA1A1A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#991515] disabled:opacity-50"
                >
                  {revokeBusy ? "Revoking..." : "Confirm Revoke"}
                </button>
                <button
                  type="button"
                  disabled={isAnyBusy}
                  onClick={() => setConfirmRevoke(false)}
                  className="min-h-11 cursor-pointer rounded-full border border-[#DCE2EC] bg-white px-3.5 py-2 text-xs font-semibold text-[#525B69] hover:bg-[#F8FAFD] disabled:opacity-50"
                >
                  Keep
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isAnyBusy}
                onClick={() => setConfirmRevoke(true)}
                className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-[#F4C7C7] bg-[#FDECEC] px-3.5 py-2 text-xs font-semibold text-[#8C1D18] hover:bg-[#FADADA] disabled:opacity-50"
              >
                <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                Revoke Link
              </button>
            )}

            {parentUrl && (
              <>
                <button
                  type="button"
                  onClick={handleCopyParentUrl}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-[#DCE2EC] bg-white px-3.5 py-2 text-xs font-semibold text-[#181C22] hover:bg-[#EEF3F9]"
                >
                  <Copy className="h-3.5 w-3.5 text-[#0B5D75]" aria-hidden="true" />
                  {linkCopied ? "Copied!" : "Copy Link"}
                </button>
                <a
                  href={parentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#DCE2EC] bg-white px-3.5 py-2 text-xs font-semibold text-[#0B5D75] hover:bg-[#EEF3F9]"
                >
                  Open
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </>
            )}
          </div>

          {parentUrl && (
            <p className="break-all rounded-xl border border-[#DCE2EC] bg-white px-2.5 py-2 font-mono text-[11px] text-[#525B69]">
              {parentUrl}
            </p>
          )}

          {linkStatus && (
            <p
              role={linkStatus.type === "err" ? "alert" : "status"}
              aria-live="polite"
              className={`rounded-xl px-3 py-2 text-xs font-medium ${
                linkStatus.type === "err"
                  ? "border border-[#F4C7C7] bg-[#FDECEC] text-[#8C1D18]"
                  : "border border-[#A7E2D4] bg-[#D7F3EC] text-[#0D4F45]"
              }`}
            >
              {linkStatus.text}
            </p>
          )}

          <p className="text-[11px] text-[#525B69]">
            Generating a new link or revoking immediately invalidates any previous parent
            link.
          </p>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            disabled={isAnyBusy}
            onClick={onClose}
            className="min-h-11 cursor-pointer rounded-full bg-[#EEF3F9] px-5 py-2 text-xs font-semibold text-[#181C22] hover:bg-[#DCE2EC] disabled:opacity-50"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

interface KillSwitchModalProps {
  open: boolean;
  isPreview: boolean;
  killSwitchActive: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export function KillSwitchModal({
  open,
  isPreview,
  killSwitchActive,
  busy,
  onClose,
  onConfirm,
}: KillSwitchModalProps) {
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancelButtonRef.current?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) {
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [open, busy, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kill-switch-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-[#DCE2EC] bg-white p-6 shadow-xl">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
              killSwitchActive
                ? "bg-[#D7F5E3] text-[#1B7A4A]"
                : "bg-[#FDECEC] text-[#BA1A1A]"
            }`}
          >
            {killSwitchActive ? (
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <h2 id="kill-switch-heading" className="text-base font-bold text-[#181C22]">
            {killSwitchActive
              ? "Resume WhatsApp Messages?"
              : "Pause All WhatsApp Messages?"}
          </h2>
        </div>

        <div className="mt-3 space-y-2.5 text-xs leading-relaxed text-[#525B69]">
          <p>
            {killSwitchActive
              ? "Turns Saathi back on so daily reminders and WhatsApp replies work normally again."
              : "Emergency safety stop: use this if Saathi sends unexpected reminders, during a family trip, or if a phone is misplaced."}
          </p>

          <div
            className={`rounded-2xl border p-3 ${
              isPreview
                ? "border-[#FDE68A] bg-[#FEF9E7] text-[#78350F]"
                : "border-[#DCE8FF] bg-[#F4F8FF] text-[#0B2A6B]"
            }`}
          >
            <ShieldAlert className="mr-1.5 inline h-3.5 w-3.5" aria-hidden="true" />
            {isPreview
              ? "Preview Mode: toggles the local browser simulation state only — live WhatsApp automations are not connected."
              : killSwitchActive
                ? "Live Mode: clears the family safety switch in Supabase immediately so scheduled reminders and WhatsApp fan-outs resume."
                : "Live Mode: sets the family safety switch in Supabase immediately to halt automated WhatsApp reminders and fan-outs."}
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelButtonRef}
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-11 cursor-pointer rounded-full border border-[#DCE2EC] bg-white px-4 py-2 text-xs font-semibold text-[#181C22] hover:bg-[#F8FAFD] disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`min-h-11 cursor-pointer rounded-full px-5 py-2 text-xs font-semibold text-white shadow-xs disabled:opacity-50 ${
              killSwitchActive
                ? "bg-[#1B7A4A] hover:bg-[#14613A]"
                : "bg-[#BA1A1A] hover:bg-[#991515]"
            }`}
          >
            {busy
              ? "Updating..."
              : killSwitchActive
                ? "Yes, Resume WhatsApp"
                : "Yes, Pause WhatsApp"}
          </button>
        </div>
      </div>
    </div>
  );
}
