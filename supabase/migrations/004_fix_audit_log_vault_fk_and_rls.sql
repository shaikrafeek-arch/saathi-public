-- =============================================================================
-- Saathi v1.1 — Fix audit_log Vault FK Deadlock & Tighten Authenticated RLS
-- Addresses:
--   - DIR-18 / ARCH-5: Dropping ON DELETE SET NULL FK on audit_log.approval_token_id
--     so deleting a vault_document (which cascades vault_approval_tokens) no longer
--     triggers trg_audit_log_immutable while preserving immutable token UUID history.
--   - DIR-18 / SEC-8: Removing overly broad direct authenticated write RLS policies
--     on families, medical_visits, and audit_log (all caregiver mutations run via
--     Next.js server-side service_role routes after full caregiver session checks).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Drop FK on audit_log.approval_token_id while retaining historical UUIDs
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  v_constraint_name text;
BEGIN
  FOR v_constraint_name IN
    SELECT tc.constraint_name
    FROM information_schema.table_constraints AS tc
    JOIN information_schema.key_column_usage AS kcu
      ON tc.constraint_name = kcu.constraint_name
     AND tc.table_schema = kcu.table_schema
    WHERE tc.constraint_type = 'FOREIGN KEY'
      AND tc.table_schema = 'public'
      AND tc.table_name = 'audit_log'
      AND kcu.column_name = 'approval_token_id'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.audit_log DROP CONSTRAINT IF EXISTS %I',
      v_constraint_name
    );
  END LOOP;
END;
$$;

COMMENT ON COLUMN public.audit_log.approval_token_id IS
  'Immutable historical reference to vault_approval_tokens(id); FK intentionally omitted so append-only audit rows remain immutable when vault documents are deleted.';

-- -----------------------------------------------------------------------------
-- 2. Tighten Direct Authenticated Write RLS Policies
--    Read policies remain intact; sensitive mutations must flow through
--    authenticated Next.js API routes (which enforce session + audit logging).
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "caregiver_update_own_family" ON public.families;
DROP POLICY IF EXISTS "caregiver_insert_own_family_visits" ON public.medical_visits;
DROP POLICY IF EXISTS "caregiver_update_own_family_visits" ON public.medical_visits;
DROP POLICY IF EXISTS "caregiver_insert_own_family_audit" ON public.audit_log;
