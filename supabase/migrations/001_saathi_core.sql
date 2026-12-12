-- =============================================================================
-- Saathi v1.0 — Core Supabase Schema (Mumbai ap-south-1)
-- Shared identically by Stage 1 (n8n + Next.js Hybrid) and Stage 2 (100% Next.js + QStash/Inngest)
-- Zero ID numbers stored in DB. Private Vault PDFs live in locked bucket: saathi-vault (public = false).
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Enums
-- -----------------------------------------------------------------------------
CREATE TYPE member_role AS ENUM ('admin', 'co_admin', 'care_circle', 'parent');
CREATE TYPE item_visibility AS ENUM ('family', 'caregivers_only', 'parent_private');
CREATE TYPE date_certainty AS ENUM ('booked_slot', 'approximate_window', 'needs_booking', 'n_a');
CREATE TYPE item_status AS ENUM ('unconfirmed', 'confirmed', 'tentative', 'declined', 'cancelled');
CREATE TYPE vault_doc_type AS ENUM (
  'masked_aadhaar',
  'pan',
  'passport',
  'voter_id',
  'driving_licence',
  'insurance_op_card',
  'other'
);
CREATE TYPE approval_status AS ENUM ('pending', 'approved', 'denied', 'expired');

-- -----------------------------------------------------------------------------
-- 2. Families & Members
-- -----------------------------------------------------------------------------
CREATE TABLE families (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  family_timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  admin_timezone text NOT NULL DEFAULT 'Asia/Tokyo',
  kill_switch_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE family_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  canonical_name text NOT NULL,
  role member_role NOT NULL,
  phone_e164 text UNIQUE NOT NULL,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  preferred_language text NOT NULL DEFAULT 'dakhini',
  phonetic_aliases text[] NOT NULL DEFAULT '{}',
  consented_at timestamptz,
  opted_out boolean NOT NULL DEFAULT false,
  pause_until timestamptz,
  phone_compromised boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_family_members_family ON family_members(family_id);

-- -----------------------------------------------------------------------------
-- 3. Inbound Events (wamid Idempotency + 45s Burst Grouping + Media TTL)
-- -----------------------------------------------------------------------------
CREATE TABLE inbound_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  member_id uuid REFERENCES family_members(id) ON DELETE SET NULL,
  channel text NOT NULL CHECK (channel IN ('whatsapp', 'web_pwa')),
  wamid text UNIQUE,
  burst_group_id uuid,
  message_type text NOT NULL,
  raw_text text,
  media_ttl_expires_at timestamptz,
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_inbound_events_family_time ON inbound_events(family_id, received_at DESC);
CREATE INDEX idx_inbound_events_member ON inbound_events(member_id);

-- -----------------------------------------------------------------------------
-- 4. Calendar Items & Family Memory (FR1, FR2, Surprise Mode)
-- -----------------------------------------------------------------------------
CREATE TABLE calendar_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  subject_member_id uuid REFERENCES family_members(id) ON DELETE SET NULL,
  created_by_member_id uuid REFERENCES family_members(id) ON DELETE SET NULL,
  intent_type text NOT NULL,
  event_type text,
  title text NOT NULL,
  host_or_doctor text,
  venue text,
  city text,
  event_date date,
  event_time time,
  date_certainty date_certainty NOT NULL DEFAULT 'n_a',
  visibility item_visibility NOT NULL DEFAULT 'family',
  status item_status NOT NULL DEFAULT 'unconfirmed',
  source_ref text,
  image_hash text,
  confidence numeric(3,2),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_calendar_items_family_date ON calendar_items(family_id, event_date);
CREATE INDEX idx_calendar_items_visibility ON calendar_items(family_id, visibility, status);
CREATE INDEX idx_calendar_items_subject_member ON calendar_items(subject_member_id);
CREATE INDEX idx_calendar_items_created_by_member ON calendar_items(created_by_member_id);

-- DB-enforced view excluding caregivers_only Surprise Mode items from parent LLM context
CREATE OR REPLACE VIEW public.parent_safe_calendar_items
WITH (security_invoker = true) AS
SELECT
  id,
  family_id,
  subject_member_id,
  intent_type,
  event_type,
  title,
  host_or_doctor,
  venue,
  city,
  event_date,
  event_time,
  date_certainty,
  status,
  created_at
FROM public.calendar_items
WHERE visibility <> 'caregivers_only';

REVOKE ALL ON public.parent_safe_calendar_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.parent_safe_calendar_items TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5. VisitLoop: Medical Visits & Longitudinal Diff (FR5 Hero)
-- -----------------------------------------------------------------------------
CREATE TABLE medical_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  patient_member_id uuid NOT NULL REFERENCES family_members(id) ON DELETE CASCADE,
  visit_date date NOT NULL,
  doctor_name text,
  hospital_name text,
  prescriptions_verbatim jsonb NOT NULL DEFAULT '[]'::jsonb,
  lab_values_verbatim jsonb NOT NULL DEFAULT '[]'::jsonb,
  previous_visit_id uuid REFERENCES medical_visits(id) ON DELETE SET NULL,
  diff_summary jsonb,
  dakhini_recap_script text,
  verification_status text NOT NULL DEFAULT 'pending_caregiver'
    CHECK (verification_status IN ('pending_caregiver', 'verified', 'rejected')),
  verified_by_member_id uuid REFERENCES family_members(id) ON DELETE SET NULL,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_medical_visits_patient_date ON medical_visits(patient_member_id, visit_date DESC);
CREATE INDEX idx_medical_visits_family ON medical_visits(family_id);
CREATE INDEX idx_medical_visits_previous_visit ON medical_visits(previous_visit_id);
CREATE INDEX idx_medical_visits_verified_by_member ON medical_visits(verified_by_member_id);

-- -----------------------------------------------------------------------------
-- 6. Verbatim Symptom Mentions (Tier-2 Same-Day Alert + 90-day Prep Brief)
-- -----------------------------------------------------------------------------
CREATE TABLE symptom_mentions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  patient_member_id uuid NOT NULL REFERENCES family_members(id) ON DELETE CASCADE,
  verbatim_text text NOT NULL,
  severity_tier int NOT NULL CHECK (severity_tier IN (1, 2, 3)),
  alerted_at timestamptz,
  mentioned_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_symptom_mentions_patient_time ON symptom_mentions(patient_member_id, mentioned_at DESC);
CREATE INDEX idx_symptom_mentions_family ON symptom_mentions(family_id);

-- -----------------------------------------------------------------------------
-- 7. Family Document Mini-Vault (FR7 — Zero ID Numbers in DB, Zero LLM Access)
-- -----------------------------------------------------------------------------
CREATE TABLE vault_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  owner_member_id uuid NOT NULL REFERENCES family_members(id) ON DELETE CASCADE,
  doc_type vault_doc_type NOT NULL,
  is_masked boolean NOT NULL DEFAULT true,
  storage_path text NOT NULL,
  expiry_date date,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_vault_documents_family ON vault_documents(family_id);
CREATE INDEX idx_vault_documents_owner_member ON vault_documents(owner_member_id);

CREATE TABLE vault_approval_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES vault_documents(id) ON DELETE CASCADE,
  requester_member_id uuid NOT NULL REFERENCES family_members(id) ON DELETE CASCADE,
  recipient_phone_e164 text NOT NULL,
  token_hash text UNIQUE NOT NULL,
  status approval_status NOT NULL DEFAULT 'pending',
  decided_by_member_id uuid REFERENCES family_members(id) ON DELETE SET NULL,
  decided_at timestamptz,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_vault_tokens_pending_expiry ON vault_approval_tokens(status, expires_at);
CREATE INDEX idx_vault_approval_tokens_family ON vault_approval_tokens(family_id);
CREATE INDEX idx_vault_approval_tokens_document ON vault_approval_tokens(document_id);
CREATE INDEX idx_vault_approval_tokens_requester_member ON vault_approval_tokens(requester_member_id);
CREATE INDEX idx_vault_approval_tokens_decided_by_member ON vault_approval_tokens(decided_by_member_id);

-- Atomic first-tap-wins approval gate (15-min single-use token, zero double-send race)
CREATE OR REPLACE FUNCTION public.claim_vault_approval_token(
  p_token_hash text,
  p_decider_id uuid,
  p_decision public.approval_status
)
RETURNS TABLE (
  claimed boolean,
  token_id uuid,
  document_id uuid,
  recipient_phone_e164 text,
  final_status public.approval_status
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.vault_approval_tokens%ROWTYPE;
BEGIN
  IF p_decision NOT IN ('approved', 'denied') THEN
    RAISE EXCEPTION 'Decision must be approved or denied';
  END IF;

  UPDATE public.vault_approval_tokens
  SET
    status = CASE WHEN expires_at < now() THEN 'expired'::public.approval_status ELSE p_decision END,
    decided_by_member_id = p_decider_id,
    decided_at = now()
  WHERE token_hash = p_token_hash
    AND status = 'pending'
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::uuid, NULL::uuid, NULL::text, 'expired'::public.approval_status;
    RETURN;
  END IF;

  IF v_row.status = 'expired' THEN
    RETURN QUERY SELECT false, v_row.id, v_row.document_id, v_row.recipient_phone_e164, 'expired'::public.approval_status;
    RETURN;
  END IF;

  RETURN QUERY SELECT true, v_row.id, v_row.document_id, v_row.recipient_phone_e164, v_row.status;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_vault_approval_token(text, uuid, public.approval_status) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_vault_approval_token(text, uuid, public.approval_status) TO service_role;

-- -----------------------------------------------------------------------------
-- 8. Outbound Idempotency (sent_log), Append-Only Audit Log & Corrections
-- -----------------------------------------------------------------------------
CREATE TABLE sent_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  recipient_member_id uuid REFERENCES family_members(id) ON DELETE SET NULL,
  job_id text UNIQUE NOT NULL,
  channel text NOT NULL CHECK (channel IN ('whatsapp', 'web_pwa')),
  template_name text,
  message_wamid text,
  sent_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz,
  played_at timestamptz
);

CREATE INDEX idx_sent_log_rate_limit ON sent_log(recipient_member_id, sent_at DESC);
CREATE INDEX idx_sent_log_family ON sent_log(family_id);

CREATE TABLE audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  actor_member_id uuid REFERENCES family_members(id) ON DELETE SET NULL,
  action_type text NOT NULL,
  target_table text,
  target_id uuid,
  approval_token_id uuid REFERENCES vault_approval_tokens(id) ON DELETE SET NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_log_family_created ON audit_log(family_id, created_at DESC);
CREATE INDEX idx_audit_log_actor_member ON audit_log(actor_member_id);
CREATE INDEX idx_audit_log_approval_token ON audit_log(approval_token_id);

CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only; UPDATE and DELETE are prohibited';
END;
$$;

CREATE TRIGGER trg_audit_log_immutable
BEFORE UPDATE OR DELETE ON audit_log
FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

CREATE TABLE correction_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  target_table text NOT NULL,
  target_id uuid NOT NULL,
  field_name text NOT NULL,
  original_value text,
  corrected_value text,
  corrected_by_member_id uuid REFERENCES family_members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_correction_log_family ON correction_log(family_id);
CREATE INDEX idx_correction_log_corrected_by_member ON correction_log(corrected_by_member_id);

-- -----------------------------------------------------------------------------
-- 9. Row-Level Security (RLS) — Enabled on All Tables
-- -----------------------------------------------------------------------------
ALTER TABLE families ENABLE ROW LEVEL SECURITY;
ALTER TABLE family_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE inbound_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendar_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE medical_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE symptom_mentions ENABLE ROW LEVEL SECURITY;
ALTER TABLE vault_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE vault_approval_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE sent_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE correction_log ENABLE ROW LEVEL SECURITY;

-- Service role (Next.js server & Stage-1 n8n backend) bypasses RLS automatically;
-- baseline authenticated caregiver read policy scopes to matching family_id in JWT app_metadata.
CREATE POLICY "caregiver_read_own_family_calendar"
ON calendar_items FOR SELECT TO authenticated
USING (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);

CREATE POLICY "caregiver_read_own_family_visits"
ON medical_visits FOR SELECT TO authenticated
USING (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);

CREATE POLICY "caregiver_read_own_family_audit"
ON audit_log FOR SELECT TO authenticated
USING (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);

-- =============================================================================
-- Manual Supabase Storage Setup (Mumbai ap-south-1):
--   Create a PRIVATE bucket named `saathi-vault` (public = false).
--   Upload 6-8 masked PDFs manually (or dummy PDFs for live demos).
-- =============================================================================
