import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { CaregiverAuthError, requireCaregiverSession } from "@/lib/supabase/auth";
import { getPreviewStore } from "@/lib/supabase/demo-data";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import type { DateCertainty, ItemStatus, ItemVisibility } from "@/lib/supabase/types";
import {
  isValidIsoDate,
  isValidTime24,
  logAuditInsertError,
} from "@/lib/validation";

export async function POST(request: Request) {
  try {
    const session = await requireCaregiverSession();
    const body = (await request.json().catch(() => ({}))) as {
      subjectMemberId?: string;
      title?: string;
      eventDate?: string;
      eventTime?: string;
      venue?: string;
      city?: string;
      hostOrDoctor?: string;
      dateCertainty?: DateCertainty;
      visibility?: ItemVisibility;
      status?: ItemStatus;
      intentType?: string;
    };

    const title = String(body.title || "").trim();
    if (!title) {
      return NextResponse.json({ error: "Event title is required" }, { status: 400 });
    }

    const eventDate = body.eventDate?.trim() || null;
    if (eventDate && !isValidIsoDate(eventDate)) {
      return NextResponse.json(
        { error: "Invalid eventDate format (expected YYYY-MM-DD)" },
        { status: 400 }
      );
    }

    const eventTime = body.eventTime?.trim() || null;
    if (eventTime && !isValidTime24(eventTime)) {
      return NextResponse.json(
        { error: "Invalid eventTime format (expected HH:MM or HH:MM:SS)" },
        { status: 400 }
      );
    }

    const visibility: ItemVisibility =
      body.visibility === "caregivers_only"
        ? "caregivers_only"
        : body.visibility === "parent_private"
          ? "parent_private"
          : "family";
    const dateCertainty: DateCertainty =
      body.dateCertainty === "needs_booking" ||
      body.dateCertainty === "approximate_window" ||
      body.dateCertainty === "n_a"
        ? body.dateCertainty
        : "booked_slot";
    const status: ItemStatus =
      body.status === "tentative" || body.status === "unconfirmed"
        ? body.status
        : "confirmed";

    const nowIso = new Date().toISOString();

    if (session.mode === "preview") {
      const store = getPreviewStore();
      const subj = store.members.find((m) => m.id === body.subjectMemberId);
      const itemId = `c-${randomUUID()}`;
      const newItem = {
        id: itemId,
        family_id: store.family.id,
        subject_member_id: subj?.id || null,
        subject_name: subj?.canonical_name || "Family",
        intent_type: body.intentType || "family_event",
        event_type: visibility === "caregivers_only" ? "surprise" : "event",
        title,
        host_or_doctor: body.hostOrDoctor?.trim() || null,
        venue: body.venue?.trim() || null,
        city: body.city?.trim() || null,
        event_date: eventDate,
        event_time: eventTime,
        date_certainty: dateCertainty,
        visibility,
        status,
        confidence: 1,
        created_at: nowIso,
      };
      store.calendarItems.push(newItem);
      store.auditLog.unshift({
        id: `a-${randomUUID()}`,
        family_id: store.family.id,
        actor_name: session.canonicalName,
        action_type:
          visibility === "caregivers_only"
            ? "surprise_event_created"
            : "calendar_item_created",
        target_table: "calendar_items",
        target_id: itemId,
        metadata: { title, visibility, event_date: newItem.event_date },
        created_at: nowIso,
      });
      return NextResponse.json({ ok: true, item: newItem }, { status: 201 });
    }

    const supabase = createSupabaseServiceClient();
    let validSubjectId: string | null = null;
    if (body.subjectMemberId) {
      const { data: subjRow } = await supabase
        .from("family_members")
        .select("id")
        .eq("id", body.subjectMemberId)
        .eq("family_id", session.familyId)
        .single();
      if (!subjRow) {
        return NextResponse.json(
          { error: "Subject member does not belong to this family" },
          { status: 400 }
        );
      }
      validSubjectId = subjRow.id as string;
    }

    const { data: item, error } = await supabase
      .from("calendar_items")
      .insert({
        family_id: session.familyId,
        subject_member_id: validSubjectId,
        created_by_member_id: session.memberId,
        intent_type: body.intentType || "family_event",
        event_type: visibility === "caregivers_only" ? "surprise" : "event",
        title,
        host_or_doctor: body.hostOrDoctor?.trim() || null,
        venue: body.venue?.trim() || null,
        city: body.city?.trim() || null,
        event_date: eventDate,
        event_time: eventTime,
        date_certainty: dateCertainty,
        visibility,
        status,
        confidence: 1.0,
      })
      .select("*")
      .single();

    if (error || !item) {
      if (error) console.error("[POST /api/calendar] Insert error:", error.message);
      return NextResponse.json(
        { error: "Failed to save calendar event" },
        { status: 500 }
      );
    }

    const { error: auditErr } = await supabase.from("audit_log").insert({
      family_id: session.familyId,
      actor_member_id: session.memberId,
      action_type:
        visibility === "caregivers_only"
          ? "surprise_event_created"
          : "calendar_item_created",
      target_table: "calendar_items",
      target_id: item.id,
      metadata: { title, visibility, event_date: item.event_date },
    });
    logAuditInsertError("POST /api/calendar", auditErr);

    return NextResponse.json({ ok: true, item }, { status: 201 });
  } catch (err) {
    if (err instanceof CaregiverAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[POST /api/calendar] Unexpected error:", err);
    return NextResponse.json(
      { error: "Failed to save calendar event" },
      { status: 500 }
    );
  }
}
