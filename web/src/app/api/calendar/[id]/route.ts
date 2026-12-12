import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { CaregiverAuthError, requireCaregiverSession } from "@/lib/supabase/auth";
import { getPreviewStore } from "@/lib/supabase/demo-data";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import type { ItemStatus, ItemVisibility } from "@/lib/supabase/types";
import {
  isValidIsoDate,
  isValidTime24,
  logAuditInsertError,
} from "@/lib/validation";

const VALID_VISIBILITIES = new Set<ItemVisibility>([
  "family",
  "caregivers_only",
  "parent_private",
]);

function normalizeStatus(raw: unknown): ItemStatus | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (
    trimmed === "confirmed" ||
    trimmed === "tentative" ||
    trimmed === "unconfirmed" ||
    trimmed === "declined" ||
    trimmed === "cancelled"
  ) {
    return trimmed;
  }
  return undefined;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireCaregiverSession();
    const { id } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      title?: string;
      event_date?: string | null;
      eventDate?: string | null;
      event_time?: string | null;
      eventTime?: string | null;
      venue?: string | null;
      city?: string | null;
      host_or_doctor?: string | null;
      hostOrDoctor?: string | null;
      visibility?: ItemVisibility;
      status?: string;
    };

    const titleRaw = body.title !== undefined ? String(body.title).trim() : undefined;
    if (titleRaw !== undefined && !titleRaw) {
      return NextResponse.json(
        { error: "Event title cannot be empty" },
        { status: 400 }
      );
    }

    const visibility =
      body.visibility && VALID_VISIBILITIES.has(body.visibility)
        ? body.visibility
        : undefined;
    const status = normalizeStatus(body.status);
    if (body.status !== undefined && !status) {
      return NextResponse.json({ error: "Invalid event status" }, { status: 400 });
    }

    const eventDate =
      body.event_date !== undefined
        ? body.event_date?.trim() || null
        : body.eventDate !== undefined
          ? body.eventDate?.trim() || null
          : undefined;
    if (eventDate && !isValidIsoDate(eventDate)) {
      return NextResponse.json(
        { error: "Invalid eventDate format (expected YYYY-MM-DD)" },
        { status: 400 }
      );
    }

    const eventTime =
      body.event_time !== undefined
        ? body.event_time?.trim() || null
        : body.eventTime !== undefined
          ? body.eventTime?.trim() || null
          : undefined;
    if (eventTime && !isValidTime24(eventTime)) {
      return NextResponse.json(
        { error: "Invalid eventTime format (expected HH:MM or HH:MM:SS)" },
        { status: 400 }
      );
    }

    const venue =
      body.venue !== undefined ? body.venue?.trim() || null : undefined;
    const city = body.city !== undefined ? body.city?.trim() || null : undefined;
    const hostOrDoctor =
      body.host_or_doctor !== undefined
        ? body.host_or_doctor?.trim() || null
        : body.hostOrDoctor !== undefined
          ? body.hostOrDoctor?.trim() || null
          : undefined;

    const nowIso = new Date().toISOString();

    if (session.mode === "preview") {
      const store = getPreviewStore();
      const item = store.calendarItems.find(
        (c) => c.id === id && c.family_id === session.familyId
      );
      if (!item) {
        return NextResponse.json(
          { error: "Calendar event not found" },
          { status: 404 }
        );
      }

      if (titleRaw !== undefined) item.title = titleRaw;
      if (eventDate !== undefined) item.event_date = eventDate;
      if (eventTime !== undefined) item.event_time = eventTime;
      if (venue !== undefined) item.venue = venue;
      if (city !== undefined) item.city = city;
      if (hostOrDoctor !== undefined) item.host_or_doctor = hostOrDoctor;
      if (visibility !== undefined) {
        item.visibility = visibility;
        item.event_type = visibility === "caregivers_only" ? "surprise" : "event";
      }
      if (status !== undefined) item.status = status;

      store.auditLog.unshift({
        id: `a-${randomUUID()}`,
        family_id: store.family.id,
        actor_name: session.canonicalName,
        action_type: "calendar_item_updated",
        target_table: "calendar_items",
        target_id: id,
        metadata: { title: item.title, status: item.status, visibility: item.visibility },
        created_at: nowIso,
      });

      return NextResponse.json({ ok: true, item });
    }

    const supabase = createSupabaseServiceClient();
    const { data: existing, error: findErr } = await supabase
      .from("calendar_items")
      .select("id, family_id")
      .eq("id", id)
      .eq("family_id", session.familyId)
      .single();

    if (findErr || !existing) {
      return NextResponse.json(
        { error: "Calendar event not found" },
        { status: 404 }
      );
    }

    const updates: Record<string, unknown> = { updated_at: nowIso };
    if (titleRaw !== undefined) updates.title = titleRaw;
    if (eventDate !== undefined) updates.event_date = eventDate;
    if (eventTime !== undefined) updates.event_time = eventTime;
    if (venue !== undefined) updates.venue = venue;
    if (city !== undefined) updates.city = city;
    if (hostOrDoctor !== undefined) updates.host_or_doctor = hostOrDoctor;
    if (visibility !== undefined) {
      updates.visibility = visibility;
      updates.event_type = visibility === "caregivers_only" ? "surprise" : "event";
    }
    if (status !== undefined) updates.status = status;

    const { data: updated, error: updateErr } = await supabase
      .from("calendar_items")
      .update(updates)
      .eq("id", id)
      .eq("family_id", session.familyId)
      .select("*")
      .single();

    if (updateErr || !updated) {
      if (updateErr) console.error("[PATCH /api/calendar/[id]] Update error:", updateErr.message);
      return NextResponse.json(
        { error: "Failed to update calendar event" },
        { status: 500 }
      );
    }

    const { error: auditErr } = await supabase.from("audit_log").insert({
      family_id: session.familyId,
      actor_member_id: session.memberId,
      action_type: "calendar_item_updated",
      target_table: "calendar_items",
      target_id: id,
      metadata: {
        title: updated.title,
        status: updated.status,
        visibility: updated.visibility,
      },
    });
    logAuditInsertError("PATCH /api/calendar/[id]", auditErr);

    return NextResponse.json({ ok: true, item: updated });
  } catch (err) {
    if (err instanceof CaregiverAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[PATCH /api/calendar/[id]] Unexpected error:", err);
    return NextResponse.json(
      { error: "Failed to update calendar event" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireCaregiverSession();
    const { id } = await context.params;
    const nowIso = new Date().toISOString();

    if (session.mode === "preview") {
      const store = getPreviewStore();
      const item = store.calendarItems.find(
        (c) => c.id === id && c.family_id === session.familyId
      );
      if (!item) {
        return NextResponse.json(
          { error: "Calendar event not found" },
          { status: 404 }
        );
      }

      item.status = "cancelled";
      store.auditLog.unshift({
        id: `a-${randomUUID()}`,
        family_id: store.family.id,
        actor_name: session.canonicalName,
        action_type: "calendar_item_cancelled",
        target_table: "calendar_items",
        target_id: id,
        metadata: { title: item.title },
        created_at: nowIso,
      });

      return NextResponse.json({ ok: true, item });
    }

    const supabase = createSupabaseServiceClient();
    const { data: updated, error } = await supabase
      .from("calendar_items")
      .update({ status: "cancelled", updated_at: nowIso })
      .eq("id", id)
      .eq("family_id", session.familyId)
      .select("*")
      .single();

    if (error || !updated) {
      if (error) console.error("[DELETE /api/calendar/[id]] Cancel error:", error.message);
      return NextResponse.json(
        { error: "Calendar event not found" },
        { status: 404 }
      );
    }

    const { error: auditErr } = await supabase.from("audit_log").insert({
      family_id: session.familyId,
      actor_member_id: session.memberId,
      action_type: "calendar_item_cancelled",
      target_table: "calendar_items",
      target_id: id,
      metadata: { title: updated.title },
    });
    logAuditInsertError("DELETE /api/calendar/[id]", auditErr);

    return NextResponse.json({ ok: true, item: updated });
  } catch (err) {
    if (err instanceof CaregiverAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[DELETE /api/calendar/[id]] Unexpected error:", err);
    return NextResponse.json(
      { error: "Failed to cancel calendar event" },
      { status: 500 }
    );
  }
}
