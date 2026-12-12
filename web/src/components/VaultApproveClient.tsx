"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Lock,
  ShieldCheck,
  XCircle,
} from "lucide-react";

interface GateDetails {
  mode: "live" | "preview";
  status: "pending" | "approved" | "denied" | "expired";
  expiresAt: string;
  ownerName: string;
  docType: string;
  recipientLabel: string;
}

interface VaultApproveClientProps {
  token: string;
  caregiverName: string;
  mode: "live" | "preview";
}

function formatExpiryIst(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return (
    new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(parsed) + " IST"
  );
}

export function VaultApproveClient({
  token,
  caregiverName,
  mode,
}: VaultApproveClientProps) {
  const [details, setDetails] = useState<GateDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [outcome, setOutcome] = useState<{
    claimed: boolean;
    finalStatus: string;
    signedUrl?: string;
    previewNote?: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/vault/approve", {
      method: "GET",
      headers: { "x-saathi-approval-token": token },
      credentials: "same-origin",
      cache: "no-store",
    })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Approval link unavailable");
        if (active) setDetails(json);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Could not load request");
        }
      });
    return () => {
      active = false;
    };
  }, [token]);

  async function decide(decision: "approved" | "denied") {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/vault/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, decision }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Decision failed");
      setOutcome(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F7F9FC] px-4 py-10 text-[#181C22]">
      <div className="m3-card w-full max-w-md rounded-3xl p-7">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#E6F4EA] text-[#137333]">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-[#181C22]">
                Saathi — Document Share Approval
              </h1>
              <p className="text-xs text-[#525B69]">
                {mode === "preview"
                  ? "Preview Mode · Simulated single-use gate"
                  : `Reviewing as ${caregiverName}`}
              </p>
            </div>
          </div>
        </div>

        {error && (
          <div className="space-y-4">
            <div
              role="alert"
              aria-live="polite"
              className="rounded-2xl border border-[#F2B8B5] bg-[#FCE8E6] px-4 py-3 text-sm text-[#8C1D18]"
            >
              {error}
            </div>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-[#1A56DB] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Caregiver Dashboard
            </Link>
          </div>
        )}

        {!error && !details && !outcome && (
          <div role="status" aria-live="polite" className="py-8 text-center text-sm text-[#525B69]">
            Verifying approval request...
          </div>
        )}

        {details && !outcome && (
          <div className="space-y-5">
            <div className="m3-tonal-surface space-y-2.5 p-4 text-sm">
              <div>
                <span className="text-[#525B69]">Document Owner:</span>{" "}
                <strong className="text-[#181C22]">{details.ownerName}</strong>
              </div>
              <div>
                <span className="text-[#525B69]">Document Type:</span>{" "}
                <strong className="uppercase text-[#137333]">
                  {details.docType.replace(/_/g, " ")}
                </strong>
              </div>
              <div>
                <span className="text-[#525B69]">Requested For:</span>{" "}
                <strong className="text-[#181C22]">{details.recipientLabel}</strong>
              </div>
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#B45309]">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Single-use link expires at {formatExpiryIst(details.expiresAt)}
              </div>
            </div>

            {details.status !== "pending" ? (
              <div className="space-y-4">
                <div
                  role="status"
                  className="rounded-2xl border border-[#FDE68A] bg-[#FEF3C7] px-4 py-3 text-sm text-[#78350F]"
                >
                  This approval link is already <strong>{details.status}</strong> and
                  cannot be reused.
                </div>
                <Link
                  href="/"
                  className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-[#1A56DB] hover:underline"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Back to Dashboard
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => decide("approved")}
                  className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#137333] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#0F5C29] disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Approve Share
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => decide("denied")}
                  className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#FCE8E6] px-4 py-3 text-sm font-semibold text-[#B3261E] transition hover:bg-[#F8D2CE] disabled:opacity-50"
                >
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  Deny
                </button>
              </div>
            )}
          </div>
        )}

        {outcome && (
          <div className="space-y-4">
            <div
              role="status"
              aria-live="polite"
              className="flex items-start gap-2.5 rounded-2xl border border-[#A8DAB5] bg-[#E6F4EA] p-4 text-sm text-[#0D5022]"
            >
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#137333]" aria-hidden="true" />
              <div>
                Decision recorded in immutable audit log:{" "}
                <strong className="uppercase">{outcome.finalStatus}</strong>
              </div>
            </div>

            {outcome.signedUrl && (
              <a
                href={outcome.signedUrl}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#1A56DB] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#1649B8]"
              >
                Download Approved Document (5-Min Link)
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            )}

            {outcome.previewNote && (
              <p className="rounded-2xl bg-[#EEF3F9] p-3.5 text-xs text-[#334155]">
                {outcome.previewNote}
              </p>
            )}

            <Link
              href="/"
              className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-[#1A56DB] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Caregiver Dashboard
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
