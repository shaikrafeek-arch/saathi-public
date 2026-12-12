import type { DashboardPayload, VaultDocType } from "@/lib/supabase/types";

export type TabId = "queue" | "calendar" | "vault" | "audit";

export interface CaregiverIdentity {
  memberId: string | null;
  canonicalName: string;
  role: string;
  email: string | null;
}

export type DashboardDataWithMeta = DashboardPayload & {
  unseeded?: boolean;
  currentCaregiver?: CaregiverIdentity | null;
};

export const DOC_TYPE_LABELS: Record<VaultDocType, string> = {
  masked_aadhaar: "Masked Aadhaar",
  pan: "PAN Card",
  passport: "Passport",
  insurance_op_card: "Insurance / OP Card",
  voter_id: "Voter ID",
  driving_licence: "Driving Licence",
  other: "Other",
};

export const QUICK_DOC_TYPES: VaultDocType[] = [
  "masked_aadhaar",
  "pan",
  "passport",
  "insurance_op_card",
  "voter_id",
  "driving_licence",
  "other",
];

export const ROLE_LABELS: Record<string, string> = {
  admin: "Tokyo · Admin",
  co_admin: "Demo City · Co-Admin",
  care_circle: "Bangalore · Care Circle",
  parent: "Demo City · Parent",
  preview: "Local Preview",
};

export const SHORT_ROLE_LABELS: Record<string, string> = {
  admin: "Admin",
  co_admin: "Co-Admin",
  care_circle: "Caregiver",
  parent: "Parent",
  preview: "Preview",
};

export const ACTION_LABELS: Record<string, string> = {
  visit_verified: "Approved Doctor Visit",
  visit_rejected: "Held Doctor Visit",
  surprise_event_created: "Added Surprise Plan",
  calendar_item_created: "Added Calendar Event",
  calendar_item_updated: "Updated Calendar Event",
  calendar_item_cancelled: "Cancelled Calendar Event",
  vault_document_uploaded: "Uploaded Document",
  vault_delete: "Deleted Document",
  vault_document_deleted: "Deleted Document",
  vault_share_requested: "Created Share Link",
  vault_share_approved: "Approved Document Share",
  vault_share_denied: "Denied Document Share",
  kill_switch_activated: "Paused WhatsApp",
  kill_switch_cleared: "Resumed WhatsApp",
};

export function getMemberChipClasses(role: string): {
  pill: string;
  dot: string;
} {
  switch (role) {
    case "admin":
      return {
        pill: "bg-[#DCE8FF] text-[#0B2A6B] border-[#B4CCFA]",
        dot: "bg-[#1A56DB]",
      };
    case "co_admin":
      return {
        pill: "bg-[#D7F3EC] text-[#0D4F45] border-[#A7E2D4]",
        dot: "bg-[#0F766E]",
      };
    case "care_circle":
      return {
        pill: "bg-[#E0E7FF] text-[#312E81] border-[#C7D2FE]",
        dot: "bg-[#4338CA]",
      };
    default:
      return {
        pill: "bg-[#FEF3C7] text-[#78350F] border-[#FDE68A]",
        dot: "bg-[#D97706]",
      };
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatReadableDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso.slice(0, 10);
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatAuditMetadata(metadata: Record<string, unknown>): string {
  const entries = Object.entries(metadata || {}).filter(
    ([k, v]) => v !== null && v !== undefined && k !== "storage_path"
  );
  if (entries.length === 0) return "";
  return entries
    .map(([k, v]) => `${k.replaceAll("_", " ")}: ${String(v)}`)
    .join(" · ");
}
