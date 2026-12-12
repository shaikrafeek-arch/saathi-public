"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { EyeOff, Pencil, Plus, X, XCircle } from "lucide-react";
import type {
  CalendarItemView,
  FamilyMemberView,
  ItemStatus,
  ItemVisibility,
} from "@/lib/supabase/types";

export interface CalendarEditPayload {
  title: string;
  event_date: string | null;
  event_time: string | null;
  venue: string | null;
  city: string | null;
  host_or_doctor: string | null;
  visibility: ItemVisibility;
  status: ItemStatus;
}

interface CalendarTabProps {
  calendarItems: CalendarItemView[];
  members: FamilyMemberView[];
  busyId: string | null;
  onAddEvent: (payload: {
    subjectMemberId?: string;
    title: string;
    eventDate?: string;
    eventTime?: string;
    venue?: string;
    city?: string;
    hostOrDoctor?: string;
    dateCertainty: "booked_slot" | "needs_booking";
    visibility: ItemVisibility;
  }) => Promise<boolean>;
  onUpdateEvent: (id: string, payload: CalendarEditPayload) => Promise<boolean>;
  onCancelEvent: (id: string) => Promise<void>;
}

const STATUS_BADGE: Record<ItemStatus, { label: string; classes: string }> = {
  confirmed: { label: "Confirmed", classes: "bg-[#D7F5E3] text-[#0C4F2F]" },
  tentative: { label: "Tentative", classes: "bg-[#FEF3C7] text-[#78350F]" },
  unconfirmed: { label: "Unconfirmed", classes: "bg-[#EEF3F9] text-[#475569]" },
  declined: { label: "Declined", classes: "bg-[#FDECEC] text-[#8C1D18]" },
  cancelled: { label: "Cancelled", classes: "bg-[#FDECEC] text-[#8C1D18]" },
};

const INPUT_CLASS =
  "min-h-11 w-full rounded-xl border border-[#DCE2EC] bg-[#F8FAFD] px-3 py-2 text-sm transition focus:border-[#1A56DB] focus:bg-white focus-visible:ring-2 focus-visible:ring-[#1A56DB]";

export function CalendarTab({
  calendarItems,
  members,
  busyId,
  onAddEvent,
  onUpdateEvent,
  onCancelEvent,
}: CalendarTabProps) {
  // Add form state
  const [eventTitle, setEventTitle] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [eventTime, setEventTime] = useState("");
  const [eventVenue, setEventVenue] = useState("");
  const [eventCity, setEventCity] = useState("Demo City");
  const [eventHost, setEventHost] = useState("");
  const [eventSubjectId, setEventSubjectId] = useState(members[0]?.id || "");
  const [eventCertainty, setEventCertainty] = useState<"booked_slot" | "needs_booking">(
    "booked_slot"
  );
  const [surpriseMode, setSurpriseMode] = useState(false);

  // Edit modal & cancel confirmation state
  const [editingItem, setEditingItem] = useState<CalendarItemView | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editTime, setEditTime] = useState("");
  const [editVenue, setEditVenue] = useState("");
  const [editCity, setEditCity] = useState("");
  const [editHost, setEditHost] = useState("");
  const [editVisibility, setEditVisibility] = useState<ItemVisibility>("family");
  const [editStatus, setEditStatus] = useState<ItemStatus>("confirmed");
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  const editTitleInputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const effectiveSubjectId = eventSubjectId || members[0]?.id || "";
  const isEditingBusy = editingItem ? busyId === `edit-${editingItem.id}` : false;

  useEffect(() => {
    if (!editingItem) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    editTitleInputRef.current?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !isEditingBusy) {
        setEditingItem(null);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [editingItem, isEditingBusy]);

  function openEditModal(item: CalendarItemView) {
    setConfirmCancelId(null);
    setEditingItem(item);
    setEditTitle(item.title);
    setEditDate(item.event_date || "");
    setEditTime(item.event_time ? item.event_time.slice(0, 5) : "");
    setEditVenue(item.venue || "");
    setEditCity(item.city || "");
    setEditHost(item.host_or_doctor || "");
    setEditVisibility(item.visibility);
    setEditStatus(item.status);
  }

  async function handleAddSubmit(e: FormEvent) {
    e.preventDefault();
    if (!eventTitle.trim()) return;
    const ok = await onAddEvent({
      subjectMemberId: effectiveSubjectId || undefined,
      title: eventTitle.trim(),
      eventDate: eventDate || undefined,
      eventTime: eventTime || undefined,
      venue: eventVenue.trim() || undefined,
      city: eventCity.trim() || undefined,
      hostOrDoctor: eventHost.trim() || undefined,
      dateCertainty: eventCertainty,
      visibility: surpriseMode ? "caregivers_only" : "family",
    });
    if (ok) {
      setEventTitle("");
      setEventDate("");
      setEventTime("");
      setEventVenue("");
      setEventHost("");
      setSurpriseMode(false);
    }
  }

  async function handleEditSubmit(e: FormEvent) {
    e.preventDefault();
    if (!editingItem || !editTitle.trim()) return;
    const ok = await onUpdateEvent(editingItem.id, {
      title: editTitle.trim(),
      event_date: editDate.trim() || null,
      event_time: editTime.trim() || null,
      venue: editVenue.trim() || null,
      city: editCity.trim() || null,
      host_or_doctor: editHost.trim() || null,
      visibility: editVisibility,
      status: editStatus,
    });
    if (ok) {
      setEditingItem(null);
    }
  }

  return (
    <section className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-3 lg:col-span-2">
        <div>
          <h2 className="text-base font-bold text-[#181C22]">Family Calendar</h2>
          <p className="text-xs text-[#525B69]">
            Shared plans and private caregiver surprises (IST).
          </p>
        </div>

        {calendarItems.length === 0 ? (
          <div className="rounded-3xl border border-[#DCE2EC] bg-white p-8 text-center text-xs text-[#525B69] shadow-xs">
            No calendar events scheduled yet. Use the form to add a shared plan or
            private caregiver surprise.
          </div>
        ) : (
          calendarItems.map((item) => {
            const isSurprise = item.visibility === "caregivers_only";
            const isCancelled = item.status === "cancelled";
            const needsBooking = item.date_certainty === "needs_booking";
            const statusInfo = STATUS_BADGE[item.status] || STATUS_BADGE.confirmed;
            return (
              <div
                key={item.id}
                className={`rounded-3xl border border-[#DCE2EC] border-l-4 bg-white p-4 shadow-xs ${
                  isCancelled
                    ? "border-l-[#94A3B8] opacity-75"
                    : isSurprise
                      ? "border-l-[#6D28D9]"
                      : "border-l-[#1A56DB]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          isSurprise
                            ? "bg-[#EDE9FE] text-[#4C1D95]"
                            : item.visibility === "parent_private"
                              ? "bg-[#FEF3C7] text-[#78350F]"
                              : "bg-[#DCE8FF] text-[#0B2A6B]"
                        }`}
                      >
                        {isSurprise && <EyeOff className="h-3 w-3" aria-hidden="true" />}
                        {isSurprise
                          ? "Caregivers Only"
                          : item.visibility === "parent_private"
                            ? "Parent Private"
                            : "Shared with Family"}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          isCancelled
                            ? statusInfo.classes
                            : needsBooking
                              ? "bg-[#FEF3C7] text-[#78350F]"
                              : statusInfo.classes
                        }`}
                      >
                        {isCancelled
                          ? "Cancelled"
                          : needsBooking
                            ? "Needs Booking"
                            : statusInfo.label}
                      </span>
                    </div>
                    <h3
                      className={`mt-2 text-sm font-bold text-[#181C22] ${
                        isCancelled ? "line-through" : ""
                      }`}
                    >
                      {item.title}
                    </h3>
                    <p className="text-xs text-[#525B69]">
                      {item.subject_name} · {item.event_date || "Date TBD"}
                      {item.event_time ? ` at ${item.event_time.slice(0, 5)} IST` : ""}
                      {item.venue ? ` · ${item.venue}` : ""}
                      {item.city ? `, ${item.city}` : ""}
                      {item.host_or_doctor ? ` · ${item.host_or_doctor}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyId === `edit-${item.id}` || busyId === `cancel-${item.id}`}
                      onClick={() => openEditModal(item)}
                      aria-label={`Edit ${item.title}`}
                      className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-[#DCE2EC] bg-[#F8FAFD] px-3.5 py-2 text-xs font-semibold text-[#181C22] transition hover:bg-[#EEF3F9] disabled:opacity-50"
                    >
                      <Pencil className="h-3.5 w-3.5 text-[#1A56DB]" aria-hidden="true" />
                      Edit
                    </button>

                    {!isCancelled &&
                      (confirmCancelId === item.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === `cancel-${item.id}`}
                            onClick={async () => {
                              await onCancelEvent(item.id);
                              setConfirmCancelId(null);
                            }}
                            className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-full bg-[#BA1A1A] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#991515] disabled:opacity-50"
                          >
                            {busyId === `cancel-${item.id}` ? "Cancelling..." : "Confirm Cancel"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(null)}
                            className="min-h-11 cursor-pointer rounded-full border border-[#DCE2EC] bg-white px-3.5 py-2 text-xs font-semibold text-[#525B69] hover:bg-[#F8FAFD]"
                          >
                            Keep
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === `cancel-${item.id}`}
                          onClick={() => setConfirmCancelId(item.id)}
                          aria-label={`Cancel ${item.title}`}
                          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-[#F4C7C7] bg-[#FDECEC] px-3.5 py-2 text-xs font-semibold text-[#8C1D18] transition hover:bg-[#FADADA] disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Cancel
                        </button>
                      ))}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add Event Form */}
      <form
        onSubmit={handleAddSubmit}
        className="h-fit rounded-3xl border border-[#DCE2EC] bg-white p-5 shadow-xs"
      >
        <h3 className="flex items-center gap-2 text-sm font-bold text-[#181C22]">
          <Plus className="h-4 w-4 text-[#1A56DB]" aria-hidden="true" />
          Add Calendar Event
        </h3>

        <div className="mt-4 space-y-3 text-xs">
          <div>
            <label
              htmlFor="add-event-title"
              className="mb-1 block font-semibold text-[#181C22]"
            >
              Title
            </label>
            <input
              id="add-event-title"
              required
              value={eventTitle}
              onChange={(e) => setEventTitle(e.target.value)}
              placeholder="e.g., Surprise Dinner or Eye Checkup"
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label
              htmlFor="add-event-member"
              className="mb-1 block font-semibold text-[#181C22]"
            >
              For Whom
            </label>
            <select
              id="add-event-member"
              value={effectiveSubjectId}
              onChange={(e) => setEventSubjectId(e.target.value)}
              className={INPUT_CLASS}
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.canonical_name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="add-event-date"
                className="mb-1 block font-semibold text-[#181C22]"
              >
                Date
              </label>
              <input
                id="add-event-date"
                type="date"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label
                htmlFor="add-event-time"
                className="mb-1 block font-semibold text-[#181C22]"
              >
                Time (IST)
              </label>
              <input
                id="add-event-time"
                type="time"
                value={eventTime}
                onChange={(e) => setEventTime(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="add-event-venue"
                className="mb-1 block font-semibold text-[#181C22]"
              >
                Location
              </label>
              <input
                id="add-event-venue"
                value={eventVenue}
                onChange={(e) => setEventVenue(e.target.value)}
                placeholder="Hospital / Home"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label
                htmlFor="add-event-city"
                className="mb-1 block font-semibold text-[#181C22]"
              >
                City
              </label>
              <input
                id="add-event-city"
                value={eventCity}
                onChange={(e) => setEventCity(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="add-event-host"
              className="mb-1 block font-semibold text-[#181C22]"
            >
              Host / Doctor (Optional)
            </label>
            <input
              id="add-event-host"
              value={eventHost}
              onChange={(e) => setEventHost(e.target.value)}
              placeholder="e.g., Dr. Rao"
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label
              htmlFor="add-event-certainty"
              className="mb-1 block font-semibold text-[#181C22]"
            >
              Status
            </label>
            <select
              id="add-event-certainty"
              value={eventCertainty}
              onChange={(e) =>
                setEventCertainty(e.target.value as "booked_slot" | "needs_booking")
              }
              className={INPUT_CLASS}
            >
              <option value="booked_slot">Booked</option>
              <option value="needs_booking">Needs Booking</option>
            </select>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-[#DDD6FE] bg-[#F5F3FF] p-3">
            <input
              type="checkbox"
              checked={surpriseMode}
              onChange={(e) => setSurpriseMode(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#6D28D9]"
            />
            <span>
              <strong className="block text-[#4C1D95]">
                Keep private from Ammi &amp; Baba (Surprise Plan)
              </strong>
              <span className="text-[11px] text-[#5B21B6]">
                Only caregivers can see this on the calendar.
              </span>
            </span>
          </label>

          <button
            type="submit"
            disabled={busyId === "add-event"}
            className="min-h-11 w-full cursor-pointer rounded-full bg-[#1A56DB] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#1446B8] disabled:opacity-50"
          >
            {busyId === "add-event" ? "Saving..." : "Save Event"}
          </button>
        </div>
      </form>

      {/* Edit Event Modal */}
      {editingItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-event-heading"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isEditingBusy) {
              setEditingItem(null);
            }
          }}
        >
          <form
            onSubmit={handleEditSubmit}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-[#DCE2EC] bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 id="edit-event-heading" className="text-base font-bold text-[#181C22]">
                Edit Calendar Event
              </h2>
              <button
                type="button"
                disabled={isEditingBusy}
                onClick={() => setEditingItem(null)}
                className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full text-[#525B69] hover:bg-[#EEF3F9] disabled:opacity-50"
                aria-label="Close edit event modal"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label
                  htmlFor="edit-event-title"
                  className="mb-1 block font-semibold text-[#181C22]"
                >
                  Title
                </label>
                <input
                  ref={editTitleInputRef}
                  id="edit-event-title"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="edit-event-date"
                    className="mb-1 block font-semibold text-[#181C22]"
                  >
                    Date
                  </label>
                  <input
                    id="edit-event-date"
                    type="date"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-event-time"
                    className="mb-1 block font-semibold text-[#181C22]"
                  >
                    Time (IST)
                  </label>
                  <input
                    id="edit-event-time"
                    type="time"
                    value={editTime}
                    onChange={(e) => setEditTime(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="edit-event-venue"
                    className="mb-1 block font-semibold text-[#181C22]"
                  >
                    Venue
                  </label>
                  <input
                    id="edit-event-venue"
                    value={editVenue}
                    onChange={(e) => setEditVenue(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-event-city"
                    className="mb-1 block font-semibold text-[#181C22]"
                  >
                    City
                  </label>
                  <input
                    id="edit-event-city"
                    value={editCity}
                    onChange={(e) => setEditCity(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="edit-event-host"
                  className="mb-1 block font-semibold text-[#181C22]"
                >
                  Host / Doctor
                </label>
                <input
                  id="edit-event-host"
                  value={editHost}
                  onChange={(e) => setEditHost(e.target.value)}
                  placeholder="Optional"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="edit-event-visibility"
                    className="mb-1 block font-semibold text-[#181C22]"
                  >
                    Visibility
                  </label>
                  <select
                    id="edit-event-visibility"
                    value={editVisibility}
                    onChange={(e) => setEditVisibility(e.target.value as ItemVisibility)}
                    className={INPUT_CLASS}
                  >
                    <option value="family">Shared with Family</option>
                    <option value="caregivers_only">Caregivers Only (Surprise)</option>
                    <option value="parent_private">Parent Private</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="edit-event-status"
                    className="mb-1 block font-semibold text-[#181C22]"
                  >
                    Status
                  </label>
                  <select
                    id="edit-event-status"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as ItemStatus)}
                    className={INPUT_CLASS}
                  >
                    <option value="confirmed">Confirmed</option>
                    <option value="tentative">Tentative</option>
                    <option value="unconfirmed">Unconfirmed</option>
                    <option value="declined">Declined</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={isEditingBusy}
                onClick={() => setEditingItem(null)}
                className="min-h-11 cursor-pointer rounded-full border border-[#DCE2EC] bg-white px-4 py-2 text-xs font-semibold text-[#181C22] hover:bg-[#F8FAFD] disabled:opacity-50"
              >
                Discard
              </button>
              <button
                type="submit"
                disabled={isEditingBusy}
                className="min-h-11 cursor-pointer rounded-full bg-[#1A56DB] px-5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#1446B8] disabled:opacity-50"
              >
                {isEditingBusy ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
