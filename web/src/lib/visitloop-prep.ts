import type { CalendarItemView, MedicalVisitView } from "@/lib/supabase/types";

export interface VisitPrepBrief {
  calendarItemId: string;
  title: string;
  dateIso: string;
  daysUntil: number;
  timeLabel: string;
  subjectName: string;
  locationLabel: string | null;
  priorVisitId: string | null;
  priorVisitDate: string | null;
  priorDoctorOrHospital: string | null;
  priorSummary: string | null;
  prepQuestions: string[];
  dakhiniCue: string;
  whatsappBriefText: string;
}

export interface BuildVisitPrepOptions {
  now?: Date;
  timeZone?: string;
  includeCaregiversOnly?: boolean;
  includeUnverified?: boolean;
  maxDaysAhead?: number;
}

export function getIsoDateInTimeZone(date: Date, timeZone = "Asia/Kolkata"): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function diffIsoDays(targetIso: string, baseIso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetIso) || !/^\d{4}-\d{2}-\d{2}$/.test(baseIso)) {
    return null;
  }
  const [ty, tm, td] = targetIso.split("-").map(Number);
  const [by, bm, bd] = baseIso.split("-").map(Number);
  const tUtc = Date.UTC(ty, tm - 1, td);
  const bUtc = Date.UTC(by, bm - 1, bd);
  return Math.round((tUtc - bUtc) / 86_400_000);
}

export function isMedicalCalendarItem(item: CalendarItemView): boolean {
  const intent = (item.intent_type || "").toLowerCase();
  const evType = (item.event_type || "").toLowerCase();
  return (
    intent.includes("medical") ||
    evType === "medical" ||
    evType === "appointment" ||
    evType === "doctor_visit" ||
    evType === "clinic"
  );
}

function summarizePriorVisit(visit: MedicalVisitView | undefined): string | null {
  if (!visit) return null;
  const v2 = visit.diff_summary?.visit_2_summary?.trim();
  const v1 = visit.diff_summary?.visit_1_summary?.trim();
  const follow = visit.diff_summary?.follow_up_window?.trim();
  if (v2) return v2;
  if (v1) return v1;
  if (follow) return `Follow-up note: ${follow}`;
  if (visit.prescriptions_verbatim.length > 0) {
    return visit.prescriptions_verbatim[0];
  }
  return null;
}

export function buildVisitPrepBriefs(
  calendarItems: CalendarItemView[],
  medicalVisits: MedicalVisitView[],
  options: BuildVisitPrepOptions = {}
): VisitPrepBrief[] {
  const now = options.now ?? new Date();
  const timeZone = options.timeZone ?? "Asia/Kolkata";
  const includeCaregiversOnly = options.includeCaregiversOnly ?? false;
  const includeUnverified = options.includeUnverified ?? false;
  const maxDaysAhead = options.maxDaysAhead ?? 2;
  const todayIso = getIsoDateInTimeZone(now, timeZone);

  const eligibleVisits = medicalVisits
    .filter((v) =>
      includeUnverified
        ? v.verification_status !== "rejected"
        : v.verification_status === "verified"
    )
    .sort((a, b) => (b.visit_date || "").localeCompare(a.visit_date || ""));

  const upcomingMedical = calendarItems
    .filter((item) => {
      if (!isMedicalCalendarItem(item)) return false;
      if (item.status !== "confirmed" && item.status !== "tentative") return false;
      if (!includeCaregiversOnly && item.visibility === "caregivers_only") return false;
      if (!item.event_date) return false;
      const days = diffIsoDays(item.event_date, todayIso);
      return days !== null && days >= 0 && days <= maxDaysAhead;
    })
    .map((item) => ({
      item,
      daysUntil: diffIsoDays(item.event_date as string, todayIso) as number,
    }))
    .sort((a, b) => {
      if (a.daysUntil !== b.daysUntil) return a.daysUntil - b.daysUntil;
      return (a.item.event_date || "").localeCompare(b.item.event_date || "");
    });

  return upcomingMedical.map(({ item, daysUntil }) => {
    const subjectLower = (item.subject_name || "").trim().toLowerCase();
    const priorVisit = eligibleVisits.find(
      (v) =>
        (item.subject_member_id && v.patient_member_id === item.subject_member_id) ||
        (subjectLower && (v.patient_name || "").trim().toLowerCase() === subjectLower)
    );

    const priorSummary = summarizePriorVisit(priorVisit);
    const priorPlace = priorVisit
      ? [priorVisit.doctor_name, priorVisit.hospital_name].filter(Boolean).join(" · ") || null
      : null;

    const prepQuestions: string[] = [];
    if (priorVisit && priorVisit.prescriptions_verbatim.length > 0) {
      prepQuestions.push(
        "Carry current medicine strips or latest prescription slip to confirm continuation."
      );
    } else {
      prepQuestions.push("Carry existing medicine strips and previous clinic slips for reference.");
    }
    if (priorVisit && priorVisit.lab_values_verbatim.length > 0) {
      prepQuestions.push(`Bring recent report notes (${priorVisit.lab_values_verbatim[0]}).`);
    }
    const followWindow = priorVisit?.diff_summary?.follow_up_window?.trim();
    if (followWindow) {
      prepQuestions.push(`Check prior follow-up target: ${followWindow}.`);
    }
    prepQuestions.push("Confirm next checkup window and any changes to test or clinic timings.");

    const whenLabel =
      daysUntil === 0
        ? "Aaj (Today)"
        : daysUntil === 1
          ? "Kal (T-24h Tomorrow)"
          : `In ${daysUntil} days`;
    const timeLabel = item.event_time ? `${whenLabel} · ${item.event_time}` : whenLabel;
    const locationLabel = [item.host_or_doctor, item.venue, item.city].filter(Boolean).join(" · ") || null;

    const dakhiniCue = `${
      daysUntil === 0 ? "Aaj" : "Kal"
    } ke doctor visit ke liye purana parcha, dawai ki list, aur sawal saath rakhein.`;

    const lines = [
      `VisitLoop Prep Brief — ${item.subject_name || "Family"} (${whenLabel})`,
      `Appointment: ${item.title} (${item.event_date}${item.event_time ? ` ${item.event_time}` : ""})`,
      locationLabel ? `Location: ${locationLabel}` : null,
      priorSummary ? `Previous visit note (${priorVisit?.visit_date ?? "recent"}): ${priorSummary}` : null,
      ...prepQuestions.map((q, idx) => `${idx + 1}. ${q}`),
    ].filter(Boolean);

    return {
      calendarItemId: item.id,
      title: item.title,
      dateIso: item.event_date as string,
      daysUntil,
      timeLabel,
      subjectName: item.subject_name || "Family",
      locationLabel,
      priorVisitId: priorVisit?.id ?? null,
      priorVisitDate: priorVisit?.visit_date ?? null,
      priorDoctorOrHospital: priorPlace,
      priorSummary,
      prepQuestions,
      dakhiniCue,
      whatsappBriefText: lines.join("\n"),
    };
  });
}
