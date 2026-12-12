import { NextRequest, NextResponse } from "next/server";
import { checkParentRateLimit, extractClientIp } from "@/lib/rate-limit";
import {
  isPreviewAllowed,
  isServiceRoleConfigured,
  isSupabaseConfigured,
} from "@/lib/supabase/config";
import { getPreviewParentTokenHash, getPreviewStore } from "@/lib/supabase/demo-data";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import type { CalendarItemView, MedicalVisitView } from "@/lib/supabase/types";
import { sha256Hex, timingSafeEqualHex } from "@/lib/supabase/vault-crypto";
import { buildVisitPrepBriefs, getIsoDateInTimeZone } from "@/lib/visitloop-prep";

export interface ParentPwaPayload {
  mode: "preview" | "live";
  familyName: string;
  familyTimezone: string;
  killSwitchActive: boolean;
  todayIsoIst: string;
  todayFormattedIst: string;
  caregiverNames: string[];
  upcomingEvents: CalendarItemView[];
  verifiedVisits: MedicalVisitView[];
  prepBriefs: ReturnType<typeof buildVisitPrepBriefs>;
}

const PARENT_COOKIE_NAME = "saathi_parent_token";
const PARENT_COOKIE_MAX_AGE_SECONDS = 31536000;

function formatTodayIst(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(now);
}

function filterParentSafeEvents(items: CalendarItemView[], todayIso: string): CalendarItemView[] {
  return items
    .filter((item) => {
      if (item.visibility === "caregivers_only") return false;
      if (item.status === "declined" || item.status === "cancelled") return false;
      if (item.event_date && item.event_date < todayIso) return false;
      return true;
    })
    .slice(0, 12);
}

function buildUnauthorizedResponse(message: string, clearCookie: boolean): NextResponse {
  const res = NextResponse.json(
    { error: message },
    { status: 401, headers: { "Cache-Control": "no-store" } }
  );
  if (clearCookie) {
    res.cookies.set(PARENT_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
      secure: process.env.NODE_ENV === "production",
    });
  }
  return res;
}

function attachParentCookie(
  response: NextResponse,
  rawToken: string,
  shouldSetCookie: boolean
): NextResponse {
  if (shouldSetCookie) {
    response.cookies.set(PARENT_COOKIE_NAME, rawToken, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: PARENT_COOKIE_MAX_AGE_SECONDS,
      secure: process.env.NODE_ENV === "production",
    });
  }
  return response;
}

export async function GET(request: NextRequest) {
  try {
    const clientIp = extractClientIp(request);
    const rate = checkParentRateLimit(clientIp);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please wait a moment and try again." },
        {
          status: 429,
          headers: {
            "Cache-Control": "no-store",
            "Retry-After": String(rate.retryAfterSeconds),
          },
        }
      );
    }

    const headerToken = request.headers.get("x-saathi-parent-token")?.trim() || "";
    const queryToken = request.nextUrl.searchParams.get("t")?.trim() || "";
    const cookieToken = request.cookies.get(PARENT_COOKIE_NAME)?.value?.trim() || "";
    const rawToken = headerToken || queryToken || cookieToken;
    const authenticatedViaHeaderOrQuery = Boolean(headerToken || queryToken);

    const hasCookieToken = Boolean(cookieToken);

    if (rawToken.length < 16) {
      return buildUnauthorizedResponse(
        "Parent access link required. Please ask your family caregivers for a fresh link.",
        hasCookieToken
      );
    }

    const tokenHash = sha256Hex(rawToken);
    const now = new Date();

    if (!isSupabaseConfigured() || !isServiceRoleConfigured()) {
      if (!isPreviewAllowed()) {
        return NextResponse.json(
          { error: "Service configuration unavailable" },
          { status: 503, headers: { "Cache-Control": "no-store" } }
        );
      }

      const expectedHash = getPreviewParentTokenHash();
      if (!expectedHash || !timingSafeEqualHex(expectedHash, tokenHash)) {
        return buildUnauthorizedResponse(
          "This parent link has expired or been replaced.",
          hasCookieToken
        );
      }

      const store = getPreviewStore();
      const tz = store.family.family_timezone || "Asia/Kolkata";
      const todayIsoIst = getIsoDateInTimeZone(now, tz);
      const upcomingEvents = filterParentSafeEvents(store.calendarItems, todayIsoIst);
      const verifiedVisits = store.medicalVisits
        .filter((v) => v.verification_status === "verified")
        .slice(0, 8);
      const prepBriefs = buildVisitPrepBriefs(upcomingEvents, verifiedVisits, {
        now,
        timeZone: tz,
        includeCaregiversOnly: false,
        includeUnverified: false,
      });

      const payload: ParentPwaPayload = {
        mode: "preview",
        familyName: store.family.name,
        familyTimezone: tz,
        killSwitchActive: Boolean(store.family.kill_switch_active),
        todayIsoIst,
        todayFormattedIst: formatTodayIst(now, tz),
        caregiverNames: store.members
          .filter((m) => m.role !== "parent")
          .map((m) => m.canonical_name),
        upcomingEvents,
        verifiedVisits,
        prepBriefs,
      };

      return attachParentCookie(
        NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } }),
        rawToken,
        authenticatedViaHeaderOrQuery
      );
    }

    const supabase = createSupabaseServiceClient();
    const { data: family, error: famErr } = await supabase
      .from("families")
      .select("id, name, family_timezone, kill_switch_active")
      .eq("parent_access_token_hash", tokenHash)
      .maybeSingle();

    if (famErr) {
      console.error("[GET /api/parent] Family lookup failed:", famErr.message);
      return NextResponse.json(
        { error: "Unable to load parent view" },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!family) {
      return buildUnauthorizedResponse(
        "This parent link has expired or been replaced.",
        hasCookieToken
      );
    }

    const familyId = family.id as string;
    const tz = (family.family_timezone as string) || "Asia/Kolkata";
    const todayIsoIst = getIsoDateInTimeZone(now, tz);

    const [membersRes, calendarRes, visitsRes] = await Promise.all([
      supabase
        .from("family_members")
        .select("id, canonical_name, role")
        .eq("family_id", familyId)
        .order("canonical_name", { ascending: true }),
      supabase
        .from("calendar_items")
        .select(
          "id, family_id, subject_member_id, intent_type, event_type, title, host_or_doctor, venue, city, event_date, event_time, date_certainty, visibility, status, confidence, created_at"
        )
        .eq("family_id", familyId)
        .neq("visibility", "caregivers_only")
        .not("status", "in", "(cancelled,declined)")
        .or(`event_date.gte.${todayIsoIst},event_date.is.null`)
        .order("event_date", { ascending: true, nullsFirst: false })
        .limit(30),
      supabase
        .from("medical_visits")
        .select(
          "id, family_id, patient_member_id, visit_date, doctor_name, hospital_name, prescriptions_verbatim, lab_values_verbatim, diff_summary, dakhini_recap_script, verification_status, verified_by_member_id, verified_at, created_at"
        )
        .eq("family_id", familyId)
        .eq("verification_status", "verified")
        .order("visit_date", { ascending: false })
        .limit(15),
    ]);

    const rawMembers = membersRes.data || [];
    const memberNameById = new Map<string, string>(
      rawMembers.map((m) => [m.id as string, String(m.canonical_name || "Family")])
    );

    const mappedCalendar: CalendarItemView[] = (calendarRes.data || []).map((c) => ({
      ...(c as Omit<CalendarItemView, "subject_name">),
      subject_name: c.subject_member_id
        ? memberNameById.get(c.subject_member_id as string) || "Family"
        : "Family",
    }));

    const verifiedVisits: MedicalVisitView[] = (visitsRes.data || []).map((v) => ({
      ...(v as Omit<MedicalVisitView, "patient_name" | "prescriptions_verbatim" | "lab_values_verbatim">),
      patient_name: memberNameById.get(v.patient_member_id as string) || "Parent",
      prescriptions_verbatim: Array.isArray(v.prescriptions_verbatim)
        ? v.prescriptions_verbatim.map(String)
        : [],
      lab_values_verbatim: Array.isArray(v.lab_values_verbatim)
        ? v.lab_values_verbatim.map(String)
        : [],
    }));

    const upcomingEvents = filterParentSafeEvents(mappedCalendar, todayIsoIst);
    const prepBriefs = buildVisitPrepBriefs(upcomingEvents, verifiedVisits, {
      now,
      timeZone: tz,
      includeCaregiversOnly: false,
      includeUnverified: false,
    });

    const payload: ParentPwaPayload = {
      mode: "live",
      familyName: String(family.name || "Saathi Family"),
      familyTimezone: tz,
      killSwitchActive: Boolean(family.kill_switch_active),
      todayIsoIst,
      todayFormattedIst: formatTodayIst(now, tz),
      caregiverNames: rawMembers
        .filter((m) => m.role !== "parent")
        .map((m) => String(m.canonical_name || "Caregiver")),
      upcomingEvents,
      verifiedVisits: verifiedVisits.slice(0, 8),
      prepBriefs,
    };

    return attachParentCookie(
      NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } }),
      rawToken,
      authenticatedViaHeaderOrQuery
    );
  } catch (err) {
    console.error("[GET /api/parent] Unexpected error:", err);
    return NextResponse.json(
      { error: "Unable to load parent view" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
