"use client";

import { useState } from "react";
import { CheckCircle2, ClipboardCopy, Stethoscope, XCircle } from "lucide-react";
import type { CalendarItemView, MedicalVisitView } from "@/lib/supabase/types";
import { buildVisitPrepBriefs } from "@/lib/visitloop-prep";

interface QueueTabProps {
  pendingVisits: MedicalVisitView[];
  resolvedVisits: MedicalVisitView[];
  calendarItems?: CalendarItemView[];
  familyTimezone?: string;
  busyId: string | null;
  onVerifyVisit: (visitId: string, decision: "verified" | "rejected") => Promise<void>;
}

export function QueueTab({
  pendingVisits,
  resolvedVisits,
  calendarItems = [],
  familyTimezone = "Asia/Kolkata",
  busyId,
  onVerifyVisit,
}: QueueTabProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyErrorId, setCopyErrorId] = useState<string | null>(null);
  const prepBriefs = buildVisitPrepBriefs(
    calendarItems,
    [...pendingVisits, ...resolvedVisits],
    {
      timeZone: familyTimezone,
      includeCaregiversOnly: true,
      includeUnverified: false,
    }
  );

  async function handleCopyBrief(id: string, text: string) {
    setCopyErrorId(null);
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      setCopyErrorId(id);
      setTimeout(() => setCopyErrorId((prev) => (prev === id ? null : prev)), 4000);
    }
  }

  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-[#DCE2EC] bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Stethoscope className="h-4 w-4 text-[#0B5D75]" aria-hidden="true" />
            <h2 className="text-sm font-bold text-[#181C22]">
              T-24h VisitLoop Prep Brief ({prepBriefs.length})
            </h2>
          </div>
          <span className="text-[11px] font-medium text-[#525B69]">
            Auto-runs 24h before confirmed appointments
          </span>
        </div>

        {prepBriefs.length === 0 ? (
          <p className="mt-2 text-xs text-[#525B69]">
            No medical appointments within the next 48 hours. When a doctor slot is
            confirmed, VisitLoop prepares neutral prep questions here and in the 8:30 AM
            IST daily brief.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {prepBriefs.map((brief) => (
              <div
                key={brief.calendarItemId}
                className="space-y-2 rounded-xl border border-cyan-200 bg-cyan-50/40 p-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="inline-block rounded-full bg-cyan-100 px-2.5 py-0.5 text-[11px] font-bold text-[#0B5D75]">
                      {brief.timeLabel}
                    </span>
                    <h3 className="mt-1 text-sm font-bold text-[#181C22]">
                      {brief.subjectName}: {brief.title}
                    </h3>
                    {brief.priorSummary && (
                      <p className="mt-0.5 text-xs text-[#525B69]">
                        Last verified note ({brief.priorVisitDate}): {brief.priorSummary}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyBrief(brief.calendarItemId, brief.whatsappBriefText)}
                    className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-[#DCE2EC] bg-white px-4 py-2 text-xs font-semibold text-[#181C22] hover:bg-[#EEF3F9]"
                  >
                    <ClipboardCopy className="h-3.5 w-3.5 text-[#0B5D75]" aria-hidden="true" />
                    {copiedId === brief.calendarItemId ? "Copied!" : "Copy Brief"}
                  </button>
                </div>

                {copyErrorId === brief.calendarItemId && (
                  <p role="alert" className="text-xs font-medium text-[#8C1D18]">
                    Clipboard permission denied — please copy the checklist manually.
                  </p>
                )}

                <ul className="list-disc space-y-1 pl-5 text-xs text-[#374151]">
                  {brief.prepQuestions.map((q) => (
                    <li key={q}>{q}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <h2 className="text-base font-bold text-[#181C22]">
          Pending Review ({pendingVisits.length})
        </h2>
        <p className="text-xs text-[#525B69]">
          Review doctor notes before sharing with Ammi &amp; Baba.
        </p>
      </div>

      {pendingVisits.length === 0 ? (
        <div className="rounded-3xl border border-[#B2E6C7] bg-white p-8 text-center shadow-xs">
          <CheckCircle2 className="mx-auto h-9 w-9 text-[#1B7A4A]" aria-hidden="true" />
          <p className="mt-2.5 text-sm font-semibold text-[#181C22]">All caught up</p>
          <p className="mt-1 text-xs text-[#525B69]">
            No doctor notes are waiting for review right now.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {pendingVisits.map((visit) => {
            const hasClinicalLists =
              visit.prescriptions_verbatim.length > 0 ||
              visit.lab_values_verbatim.length > 0;
            return (
              <article
                key={visit.id}
                className="overflow-hidden rounded-3xl border border-[#DCE2EC] border-l-4 border-l-[#B45309] bg-white p-5 shadow-xs"
              >
                {/* Header & Primary Decision Controls */}
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-semibold text-[#78350F]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#B45309]" aria-hidden="true" />
                      Waiting for Review
                    </span>
                    <h3 className="mt-2 text-base font-bold text-[#181C22]">
                      {visit.patient_name} — {visit.doctor_name || "Clinic Visit"}
                    </h3>
                    <p className="text-xs text-[#525B69]">
                      {visit.hospital_name || "Hospital"} · Visit Date: {visit.visit_date}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === visit.id}
                      onClick={() => onVerifyVisit(visit.id, "verified")}
                      className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-[#1B7A4A] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#14613A] disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Verify &amp; Share with Parents
                    </button>
                    <button
                      type="button"
                      disabled={busyId === visit.id}
                      onClick={() => onVerifyVisit(visit.id, "rejected")}
                      className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-[#F4C7C7] bg-[#FDECEC] px-4 py-2 text-xs font-semibold text-[#8C1D18] transition hover:bg-[#FADADA] disabled:opacity-50"
                    >
                      <XCircle className="h-4 w-4" aria-hidden="true" />
                      Hold Back
                    </button>
                  </div>
                </div>

                {/* Consolidated Clinical Summary & Meds/Labs */}
                {(visit.diff_summary || hasClinicalLists) && (
                  <div className="mt-4 space-y-3 rounded-2xl border border-[#DCE2EC] bg-[#F8FAFD] p-4">
                    {visit.diff_summary && (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <p className="text-[11px] font-semibold tracking-wide text-[#525B69] uppercase">
                            Previous Visit ({visit.diff_summary.visit_1_date || "Prior"})
                          </p>
                          <p className="mt-1 text-sm text-[#181C22]">
                            {visit.diff_summary.visit_1_summary || "No prior note"}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] font-semibold tracking-wide text-[#1A56DB] uppercase">
                            Latest Visit Notes
                          </p>
                          <p className="mt-1 text-sm font-medium text-[#181C22]">
                            {visit.diff_summary.visit_2_summary}
                          </p>
                          {visit.diff_summary.booking_note && (
                            <p className="mt-1 text-xs font-medium text-[#B45309]">
                              Follow-up: {visit.diff_summary.booking_note}
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    {hasClinicalLists && (
                      <div
                        className={`grid gap-3 sm:grid-cols-2 ${
                          visit.diff_summary ? "border-t border-[#E2E8F0] pt-3" : ""
                        }`}
                      >
                        {visit.prescriptions_verbatim.length > 0 && (
                          <div>
                            <p className="text-[11px] font-semibold tracking-wide text-[#525B69] uppercase">
                              Prescriptions
                            </p>
                            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-[#181C22]">
                              {visit.prescriptions_verbatim.map((item, idx) => (
                                <li key={idx}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {visit.lab_values_verbatim.length > 0 && (
                          <div>
                            <p className="text-[11px] font-semibold tracking-wide text-[#525B69] uppercase">
                              Test Results
                            </p>
                            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-[#181C22]">
                              {visit.lab_values_verbatim.map((item, idx) => (
                                <li key={idx}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Dakhini Voice Recap Script */}
                {visit.dakhini_recap_script && (
                  <p className="mt-3 rounded-2xl border border-[#DCE8FF] bg-[#F4F8FF] px-3.5 py-2.5 text-xs text-[#181C22]">
                    <strong className="text-[#0B2A6B]">Dakhini Voice Script:</strong> “
                    {visit.dakhini_recap_script}”
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      {resolvedVisits.length > 0 && (
        <div className="space-y-3 pt-2">
          <h3 className="text-sm font-bold text-[#525B69]">
            Past Visits ({resolvedVisits.length})
          </h3>
          {resolvedVisits.map((visit) => (
            <div
              key={visit.id}
              className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCE2EC] border-l-4 bg-white px-4 py-3.5 ${
                visit.verification_status === "verified"
                  ? "border-l-[#1B7A4A]"
                  : "border-l-[#BA1A1A]"
              }`}
            >
              <div>
                <p className="text-sm font-semibold text-[#181C22]">
                  {visit.patient_name} — {visit.doctor_name || "Clinic Visit"} (
                  {visit.visit_date})
                </p>
                <p className="text-xs text-[#525B69]">
                  {visit.hospital_name || "Hospital"}
                </p>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  visit.verification_status === "verified"
                    ? "bg-[#D7F5E3] text-[#0C4F2F]"
                    : "bg-[#FDECEC] text-[#8C1D18]"
                }`}
              >
                {visit.verification_status === "verified" ? "Shared with Family" : "On Hold"}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
