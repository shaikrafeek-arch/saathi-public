-- Stage 2: Revocable zero-login parent PWA access token (hashed SHA-256)
ALTER TABLE public.families
  ADD COLUMN IF NOT EXISTS parent_access_token_hash text UNIQUE,
  ADD COLUMN IF NOT EXISTS parent_access_rotated_at timestamptz;
