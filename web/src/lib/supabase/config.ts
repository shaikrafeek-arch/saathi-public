export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  return Boolean(
    url &&
      anon &&
      !url.includes("your-saathi-mumbai-project") &&
      !anon.includes("your_supabase_publishable")
  );
}

export function isServiceRoleConfigured(): boolean {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return Boolean(
    isSupabaseConfigured() && key && !key.includes("your_supabase_service_role")
  );
}

export function isPreviewAllowed(): boolean {
  if (process.env.SAATHI_ALLOW_PREVIEW === "true") return true;
  return process.env.NODE_ENV !== "production";
}

export function maskPhoneNumber(phoneE164: string | null | undefined): string {
  const digits = String(phoneE164 || "").replace(/[^0-9]/g, "");
  if (digits.length < 4) return "••••";
  return `•••• ${digits.slice(-4)}`;
}

export function maskRecipientLabel(
  raw: string | null | undefined,
  fallback = "Clinic / Hospital"
): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return fallback;
  if (/^\+?[\d\s().-]+$/.test(trimmed)) {
    const digits = trimmed.replace(/[^0-9]/g, "");
    if (digits.length >= 7) {
      return maskPhoneNumber(trimmed);
    }
  }
  return trimmed;
}

export function isExpiringWithin6Months(expiryDate: string | null | undefined): boolean {
  if (!expiryDate) return false;
  const parsed = Date.parse(`${expiryDate}T00:00:00Z`);
  if (Number.isNaN(parsed)) return false;
  const sixMonthsMs = 183 * 24 * 60 * 60 * 1000;
  return parsed - Date.now() <= sixMonthsMs;
}
