-- =============================================================================
-- Saathi v1.0 — Storage Bucket (saathi-vault) & Complete Caregiver RLS Policies
-- Note: 001_saathi_core.sql already defines:
--   - caregiver_read_own_family_calendar (calendar_items SELECT)
--   - caregiver_read_own_family_visits (medical_visits SELECT)
--   - caregiver_read_own_family_audit (audit_log SELECT)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Private Mini-Vault Bucket (FR7 — public = false, 10 MB cap, zero anon)
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'saathi-vault',
  'saathi-vault',
  false,
  10485760,
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- Storage RLS: authenticated caregivers scoped strictly to their family_id folder prefix
CREATE POLICY "caregiver_read_own_family_vault_objects"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'saathi-vault'
  AND (storage.foldername(name))[1] = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')
);

CREATE POLICY "caregiver_upload_own_family_vault_objects"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'saathi-vault'
  AND (storage.foldername(name))[1] = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')
);

CREATE POLICY "caregiver_delete_own_family_vault_objects"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'saathi-vault'
  AND (storage.foldername(name))[1] = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')
);

-- -----------------------------------------------------------------------------
-- 2. Families & Ring-1 Members
-- -----------------------------------------------------------------------------
CREATE POLICY "caregiver_read_own_family"
ON families FOR SELECT TO authenticated
USING (id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);

CREATE POLICY "caregiver_update_own_family"
ON families FOR UPDATE TO authenticated
USING (id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid)
WITH CHECK (id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);

CREATE POLICY "caregiver_read_own_family_members"
ON family_members FOR SELECT TO authenticated
USING (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);

-- -----------------------------------------------------------------------------
-- 3. Calendar Items (INSERT / UPDATE — SELECT exists in 001_saathi_core.sql)
-- -----------------------------------------------------------------------------
CREATE POLICY "caregiver_insert_own_family_calendar"
ON calendar_items FOR INSERT TO authenticated
WITH CHECK (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);

CREATE POLICY "caregiver_update_own_family_calendar"
ON calendar_items FOR UPDATE TO authenticated
USING (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid)
WITH CHECK (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);

-- -----------------------------------------------------------------------------
-- 4. Medical Visits (INSERT / UPDATE — SELECT exists in 001_saathi_core.sql)
-- -----------------------------------------------------------------------------
CREATE POLICY "caregiver_insert_own_family_visits"
ON medical_visits FOR INSERT TO authenticated
WITH CHECK (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);

CREATE POLICY "caregiver_update_own_family_visits"
ON medical_visits FOR UPDATE TO authenticated
USING (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid)
WITH CHECK (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);

-- -----------------------------------------------------------------------------
-- 5. Symptom Mentions
-- -----------------------------------------------------------------------------
CREATE POLICY "caregiver_read_own_family_symptoms"
ON symptom_mentions FOR SELECT TO authenticated
USING (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);

CREATE POLICY "caregiver_insert_own_family_symptoms"
ON symptom_mentions FOR INSERT TO authenticated
WITH CHECK (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);

-- -----------------------------------------------------------------------------
-- 6. Vault Metadata & 15-Min Approval Tokens (Zero ID Numbers, Zero Anon)
-- -----------------------------------------------------------------------------
CREATE POLICY "caregiver_read_own_family_vault_docs"
ON vault_documents FOR SELECT TO authenticated
USING (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);

CREATE POLICY "caregiver_insert_own_family_vault_docs"
ON vault_documents FOR INSERT TO authenticated
WITH CHECK (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);

CREATE POLICY "caregiver_delete_own_family_vault_docs"
ON vault_documents FOR DELETE TO authenticated
USING (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);

CREATE POLICY "caregiver_read_own_family_vault_tokens"
ON vault_approval_tokens FOR SELECT TO authenticated
USING (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);

CREATE POLICY "caregiver_insert_own_family_vault_tokens"
ON vault_approval_tokens FOR INSERT TO authenticated
WITH CHECK (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);

-- -----------------------------------------------------------------------------
-- 7. Sent Log, Append-Only Audit Log (INSERT only), & Corrections
-- -----------------------------------------------------------------------------
CREATE POLICY "caregiver_read_own_family_sent_log"
ON sent_log FOR SELECT TO authenticated
USING (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);

CREATE POLICY "caregiver_insert_own_family_audit"
ON audit_log FOR INSERT TO authenticated
WITH CHECK (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);

CREATE POLICY "caregiver_read_own_family_corrections"
ON correction_log FOR SELECT TO authenticated
USING (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);

CREATE POLICY "caregiver_insert_own_family_corrections"
ON correction_log FOR INSERT TO authenticated
WITH CHECK (family_id = ((select auth.jwt()) -> 'app_metadata' ->> 'family_id')::uuid);
