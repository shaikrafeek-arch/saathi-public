export type MemberRole = "admin" | "co_admin" | "care_circle" | "parent";
export type ItemVisibility = "family" | "caregivers_only" | "parent_private";
export type DateCertainty = "booked_slot" | "approximate_window" | "needs_booking" | "n_a";
export type ItemStatus = "unconfirmed" | "confirmed" | "tentative" | "declined" | "cancelled";
export type VaultDocType =
  | "masked_aadhaar"
  | "pan"
  | "passport"
  | "voter_id"
  | "driving_licence"
  | "insurance_op_card"
  | "other";
export type ApprovalStatus = "pending" | "approved" | "denied" | "expired";
export type VerificationStatus = "pending_caregiver" | "verified" | "rejected";

export interface FamilySummary {
  id: string;
  name: string;
  family_timezone: string;
  admin_timezone: string;
  kill_switch_active: boolean;
  created_at: string;
}

export interface FamilyMemberView {
  id: string;
  family_id: string;
  canonical_name: string;
  role: MemberRole;
  masked_phone: string;
  timezone: string;
  preferred_language: string;
  phonetic_aliases: string[];
  opted_out: boolean;
  pause_until: string | null;
}

export interface CalendarItemView {
  id: string;
  family_id: string;
  subject_member_id: string | null;
  subject_name: string;
  intent_type: string;
  event_type: string | null;
  title: string;
  host_or_doctor: string | null;
  venue: string | null;
  city: string | null;
  event_date: string | null;
  event_time: string | null;
  date_certainty: DateCertainty;
  visibility: ItemVisibility;
  status: ItemStatus;
  confidence: number | null;
  created_at: string;
}

export interface VisitDiffSummary {
  visit_1_date?: string;
  visit_1_summary?: string;
  visit_2_summary?: string;
  booking_note?: string;
  follow_up_window?: string;
}

export interface MedicalVisitView {
  id: string;
  family_id: string;
  patient_member_id: string;
  patient_name: string;
  visit_date: string;
  doctor_name: string | null;
  hospital_name: string | null;
  prescriptions_verbatim: string[];
  lab_values_verbatim: string[];
  diff_summary: VisitDiffSummary | null;
  dakhini_recap_script: string | null;
  verification_status: VerificationStatus;
  verified_by_member_id: string | null;
  verified_at: string | null;
  created_at: string;
}

export interface VaultDocumentView {
  id: string;
  family_id: string;
  owner_member_id: string;
  owner_name: string;
  doc_type: VaultDocType;
  is_masked: boolean;
  storage_path: string;
  expiry_date: string | null;
  expiring_within_6m: boolean;
  is_demo: boolean;
  created_at: string;
}

export interface VaultTokenView {
  id: string;
  document_id: string;
  doc_type: VaultDocType;
  owner_name: string;
  recipient_label: string;
  status: ApprovalStatus;
  expires_at: string;
  created_at: string;
}

export interface AuditLogView {
  id: string;
  family_id: string;
  actor_name: string;
  action_type: string;
  target_table: string | null;
  target_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface CaregiverSummary {
  memberId: string | null;
  canonicalName: string;
  role: string;
  email: string | null;
}

export interface DashboardPayload {
  mode: "live" | "preview";
  unseeded?: boolean;
  supabaseConfigured: boolean;
  serviceRoleConfigured: boolean;
  currentCaregiver?: CaregiverSummary | null;
  family: FamilySummary;
  members: FamilyMemberView[];
  calendarItems: CalendarItemView[];
  medicalVisits: MedicalVisitView[];
  vaultDocuments: VaultDocumentView[];
  pendingVaultTokens: VaultTokenView[];
  auditLog: AuditLogView[];
}
