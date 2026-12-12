"use client";

import type { AuditLogView } from "@/lib/supabase/types";
import { ACTION_LABELS, formatAuditMetadata } from "./dashboardTypes";

interface AuditTabProps {
  auditLog: AuditLogView[];
}

function formatAuditTimestampIst(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return (
    new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(parsed) + " IST"
  );
}

export function AuditTab({ auditLog }: AuditTabProps) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-base font-bold text-[#181C22]">Recent Activity</h2>
        <p className="text-xs text-[#525B69]">
          Permanent log of approvals, document shares, and schedule updates (IST).
        </p>
      </div>

      {auditLog.length === 0 ? (
        <div className="rounded-3xl border border-[#DCE2EC] bg-white p-8 text-center text-xs text-[#525B69] shadow-xs">
          No caregiver activity recorded yet.
        </div>
      ) : (
        <div className="space-y-2.5">
          {auditLog.map((entry) => {
            const readableAction =
              ACTION_LABELS[entry.action_type] || entry.action_type.replaceAll("_", " ");
            const details = formatAuditMetadata(entry.metadata);
            return (
              <div
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#DCE2EC] bg-white px-4 py-3 text-xs shadow-xs"
              >
                <div>
                  <span className="font-bold text-[#181C22]">{entry.actor_name}</span>{" "}
                  <span className="rounded-full bg-[#EEF3F9] px-2.5 py-0.5 font-semibold text-[#1A56DB]">
                    {readableAction}
                  </span>
                  {details && <p className="mt-1 text-[11px] text-[#525B69]">{details}</p>}
                </div>
                <time dateTime={entry.created_at} className="text-[11px] text-[#525B69]">
                  {formatAuditTimestampIst(entry.created_at)}
                </time>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
