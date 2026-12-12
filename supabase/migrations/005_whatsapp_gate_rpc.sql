-- =============================================================================
-- Saathi Stage-1.5 — Lightweight n8n -> Supabase Kill Switch & Atomic WAMID Gate
-- Addresses:
--   - ARCH-1: Syncs Dashboard Emergency Kill Switch & phone_compromised flag
--             to live WhatsApp inbound, fanout, daily reminder, and digest flows.
--   - QA-3:   Eliminates the concurrent Meta retry race in n8n staticData via
--             atomic INSERT ... ON CONFLICT (wamid) DO NOTHING in inbound_events
--             (zero PHI: raw_text stays NULL).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.saathi_whatsapp_gate(
  p_family_id uuid,
  p_wamid text DEFAULT NULL,
  p_sender_phone text DEFAULT NULL,
  p_message_type text DEFAULT 'text'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_kill_switch boolean;
  v_member_id uuid;
  v_phone_compromised boolean := false;
  v_digits text;
  v_wamid text := NULLIF(btrim(COALESCE(p_wamid, '')), '');
  v_msg_type text := COALESCE(NULLIF(btrim(COALESCE(p_message_type, '')), ''), 'text');
  v_inserted_id uuid;
  v_duplicate boolean := false;
BEGIN
  SELECT f.kill_switch_active
    INTO v_kill_switch
  FROM public.families AS f
  WHERE f.id = p_family_id;

  IF v_kill_switch IS NULL THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'kill_switch_active', false,
      'phone_compromised', false,
      'duplicate', false,
      'family_not_found', true
    );
  END IF;

  v_digits := regexp_replace(COALESCE(p_sender_phone, ''), '[^0-9]', '', 'g');
  IF length(v_digits) >= 10 THEN
    SELECT fm.id, COALESCE(fm.phone_compromised, false)
      INTO v_member_id, v_phone_compromised
    FROM public.family_members AS fm
    WHERE fm.family_id = p_family_id
      AND right(regexp_replace(fm.phone_e164, '[^0-9]', '', 'g'), 10) = right(v_digits, 10)
    ORDER BY fm.created_at ASC
    LIMIT 1;
  END IF;

  IF COALESCE(v_kill_switch, false) OR COALESCE(v_phone_compromised, false) THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'kill_switch_active', COALESCE(v_kill_switch, false),
      'phone_compromised', COALESCE(v_phone_compromised, false),
      'duplicate', false
    );
  END IF;

  IF v_wamid IS NOT NULL THEN
    INSERT INTO public.inbound_events (
      family_id,
      member_id,
      channel,
      wamid,
      message_type,
      raw_text
    )
    VALUES (
      p_family_id,
      v_member_id,
      'whatsapp',
      v_wamid,
      v_msg_type,
      NULL
    )
    ON CONFLICT (wamid) DO NOTHING
    RETURNING id INTO v_inserted_id;

    v_duplicate := (v_inserted_id IS NULL);
  END IF;

  RETURN jsonb_build_object(
    'allowed', NOT v_duplicate,
    'kill_switch_active', false,
    'phone_compromised', false,
    'duplicate', v_duplicate
  );
END;
$$;

REVOKE ALL ON FUNCTION public.saathi_whatsapp_gate(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.saathi_whatsapp_gate(uuid, text, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.saathi_family_kill_switch_status(
  p_family_id uuid
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'kill_switch_active',
    COALESCE((SELECT f.kill_switch_active FROM public.families AS f WHERE f.id = p_family_id), false)
  );
$$;

REVOKE ALL ON FUNCTION public.saathi_family_kill_switch_status(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.saathi_family_kill_switch_status(uuid) TO service_role;
