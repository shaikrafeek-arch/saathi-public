const DUMMY_ORIGIN = "https://saathi.local";

export function sanitizeNextPath(raw: string | null | undefined): string {
  if (!raw) return "/";
  const trimmed = raw.trim();
  if (!trimmed) return "/";
  // Reject ASCII control characters (0x00-0x1F, 0x7F) and any backslashes
  if (/[\u0000-\u001F\u007F\\]/.test(trimmed)) return "/";
  // Must begin with a single forward slash
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\")
  ) {
    return "/";
  }
  // Reject URL-encoded forward/backslash right after leading slash (/%2f, /%5c)
  if (/^\/%(?:2f|5c)/i.test(trimmed)) {
    return "/";
  }
  try {
    const parsed = new URL(trimmed, DUMMY_ORIGIN);
    if (parsed.origin !== DUMMY_ORIGIN) return "/";
    if (!parsed.pathname.startsWith("/") || parsed.pathname.startsWith("//")) {
      return "/";
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/";
  }
}
