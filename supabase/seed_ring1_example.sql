-- =============================================================================
-- Saathi — Safe Idempotent Ring-1 Seed Template (NO REAL PHONE NUMBERS OR PII)
-- Safe to run repeatedly in Supabase SQL Editor after replacing placeholders.
-- =============================================================================

WITH existing_fam AS (
  SELECT id
  FROM public.families
  WHERE name = 'Shaik Family'
  ORDER BY created_at ASC
  LIMIT 1
),
inserted_fam AS (
  INSERT INTO public.families (name, family_timezone, admin_timezone)
  SELECT 'Shaik Family', 'Asia/Kolkata', 'Asia/Tokyo'
  WHERE NOT EXISTS (SELECT 1 FROM existing_fam)
  RETURNING id
),
fam AS (
  SELECT id FROM inserted_fam
  UNION ALL
  SELECT id FROM existing_fam
  LIMIT 1
)
INSERT INTO public.family_members (
  family_id, canonical_name, role, phone_e164, timezone, preferred_language, phonetic_aliases, consented_at
)
SELECT
  fam.id,
  m.canonical_name,
  m.role::public.member_role,
  m.phone_e164,
  m.timezone,
  m.preferred_language,
  m.phonetic_aliases,
  now()
FROM fam
CROSS JOIN (
  VALUES
    ('Imran',    'admin',       '+910000000001', 'Asia/Tokyo',   'english', ARRAY['imran','rafeek','bade']),
    ('Zoya', 'co_admin',    '+910000000002', 'Asia/Kolkata', 'dakhini', ARRAY['zoya','beti','baji']),
    ('Bilal',    'care_circle', '+910000000003', 'Asia/Kolkata', 'english', ARRAY['bilal','arif','chote','chota']),
    ('Baba',     'parent',      '+910000000004', 'Asia/Kolkata', 'dakhini', ARRAY['baba','abba','abbu','dad','papa']),
    ('Ammi',     'parent',      '+910000000005', 'Asia/Kolkata', 'dakhini', ARRAY['ammi','amma','mom','mummy'])
) AS m(canonical_name, role, phone_e164, timezone, preferred_language, phonetic_aliases)
ON CONFLICT (phone_e164) DO NOTHING;
