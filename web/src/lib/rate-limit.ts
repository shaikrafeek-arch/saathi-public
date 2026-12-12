interface RateBucket {
  count: number;
  resetAt: number;
}

const PARENT_WINDOW_MS = 60_000;
const PARENT_MAX_REQUESTS = 60;
const MAX_BUCKETS = 2000;

const buckets = new Map<string, RateBucket>();

export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

export function checkParentRateLimit(
  key: string,
  nowMs = Date.now(),
  maxRequests = PARENT_MAX_REQUESTS,
  windowMs = PARENT_WINDOW_MS
): { allowed: boolean; retryAfterSeconds: number; remaining: number } {
  // Periodic cleanup if bucket map grows large
  if (buckets.size > MAX_BUCKETS) {
    for (const [k, b] of buckets.entries()) {
      if (b.resetAt <= nowMs) buckets.delete(k);
    }
  }

  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= nowMs) {
    buckets.set(key, { count: 1, resetAt: nowMs + windowMs });
    return {
      allowed: true,
      retryAfterSeconds: Math.ceil(windowMs / 1000),
      remaining: Math.max(0, maxRequests - 1),
    };
  }

  if (existing.count >= maxRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000));
    return {
      allowed: false,
      retryAfterSeconds,
      remaining: 0,
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000)),
    remaining: Math.max(0, maxRequests - existing.count),
  };
}

export function resetParentRateLimitForTests(): void {
  buckets.clear();
}
