"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  History,
  Info,
  Lock,
  LogIn,
  LogOut,
  Power,
  ShieldCheck,
  Stethoscope,
  Users,
  X,
} from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { AuditTab } from "./AuditTab";
import { CalendarTab, type CalendarEditPayload } from "./CalendarTab";
import { FamilyModal, KillSwitchModal } from "./DashboardModals";
import { QueueTab } from "./QueueTab";
import { VaultTab } from "./VaultTab";
import {
  SHORT_ROLE_LABELS,
  type CaregiverIdentity,
  type DashboardDataWithMeta,
  type TabId,
} from "./dashboardTypes";
import type { ItemVisibility } from "@/lib/supabase/types";

interface BannerMessage {
  type: "ok" | "err" | "warn";
  text: string;
}

export default function SaathiDashboard({
  initialData,
  currentCaregiver = null,
}: {
  initialData: DashboardDataWithMeta;
  currentCaregiver?: CaregiverIdentity | null;
}) {
  const router = useRouter();
  const [data, setData] = useState<DashboardDataWithMeta>(initialData);
  const [tab, setTab] = useState<TabId>("queue");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<BannerMessage | null>(null);
  const [showKillModal, setShowKillModal] = useState(false);
  const [showFamilyModal, setShowFamilyModal] = useState(false);
  const [generatedLink, setGeneratedLink] = useState<{
    url: string;
    expiresAt: string;
    docLabel: string;
  } | null>(null);

  const activeCaregiver = currentCaregiver ?? data.currentCaregiver ?? null;
  const isPreview = data.mode === "preview" || !data.serviceRoleConfigured;
  const isLiveSignedIn = Boolean(activeCaregiver && data.mode === "live");
  const isUnseeded = Boolean(data.unseeded);

  function handleSelectTab(nextTab: TabId) {
    setTab(nextTab);
    setBannerMsg(null);
  }

  async function refreshDashboard(): Promise<boolean> {
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (!res.ok) {
        setBannerMsg({
          type: "warn",
          text: "Saved, but could not refresh the dashboard automatically. Please reload the page.",
        });
        return false;
      }
      const next = (await res.json()) as DashboardDataWithMeta;
      setData(next);
      return true;
    } catch {
      setBannerMsg({
        type: "warn",
        text: "Saved, but network error prevented refreshing the view. Please reload the page.",
      });
      return false;
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
      router.push("/login");
      router.refresh();
    } catch (err) {
      setBannerMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Could not sign out.",
      });
      setSigningOut(false);
    }
  }

  async function handleVerifyVisit(visitId: string, decision: "verified" | "rejected") {
    setBusyId(visitId);
    setBannerMsg(null);
    try {
      const res = await fetch(`/api/visits/${visitId}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          caregiverName: activeCaregiver?.canonicalName ?? "Caregiver",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Update failed");
      const refreshed = await refreshDashboard();
      if (refreshed) {
        setBannerMsg({
          type: "ok",
          text:
            decision === "verified"
              ? "Doctor visit verified and shared with Ammi & Baba."
              : "Doctor visit kept on hold for caregiver review.",
        });
      }
    } catch (err) {
      setBannerMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to update visit",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleAddEvent(payload: {
    subjectMemberId?: string;
    title: string;
    eventDate?: string;
    eventTime?: string;
    venue?: string;
    city?: string;
    hostOrDoctor?: string;
    dateCertainty: "booked_slot" | "needs_booking";
    visibility: ItemVisibility;
  }): Promise<boolean> {
    setBusyId("add-event");
    setBannerMsg(null);
    try {
      const res = await fetch("/api/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          familyId: data.family.id,
          ...payload,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save event");
      const refreshed = await refreshDashboard();
      if (refreshed) {
        setBannerMsg({
          type: "ok",
          text:
            payload.visibility === "caregivers_only"
              ? "Saved as a private caregiver surprise plan — hidden from Ammi & Baba."
              : "Event saved to shared family calendar.",
        });
      }
      return true;
    } catch (err) {
      setBannerMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to save event",
      });
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function handleUpdateEvent(
    id: string,
    payload: CalendarEditPayload
  ): Promise<boolean> {
    setBusyId(`edit-${id}`);
    setBannerMsg(null);
    try {
      const res = await fetch(`/api/calendar/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update event");
      const refreshed = await refreshDashboard();
      if (refreshed) {
        setBannerMsg({
          type: "ok",
          text: "Calendar event updated.",
        });
      }
      return true;
    } catch (err) {
      setBannerMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to update event",
      });
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancelEvent(id: string) {
    setBusyId(`cancel-${id}`);
    setBannerMsg(null);
    try {
      const res = await fetch(`/api/calendar/${id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to cancel event");
      const refreshed = await refreshDashboard();
      if (refreshed) {
        setBannerMsg({
          type: "ok",
          text: "Calendar event cancelled.",
        });
      }
    } catch (err) {
      setBannerMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to cancel event",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleVaultUpload(form: FormData): Promise<boolean> {
    setBusyId("vault-upload");
    setBannerMsg(null);
    try {
      const res = await fetch("/api/vault/upload", {
        method: "POST",
        body: form,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Upload failed");
      const refreshed = await refreshDashboard();
      if (refreshed) {
        if (json.previewOnly || isPreview) {
          setBannerMsg({
            type: "warn",
            text:
              json.message ||
              "Preview mode only: metadata simulated locally — real file was NOT saved.",
          });
        } else {
          setBannerMsg({
            type: "ok",
            text: "Document saved safely to Family Documents.",
          });
        }
      }
      return true;
    } catch (err) {
      setBannerMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Upload failed",
      });
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteDocument(docId: string) {
    setBusyId(`delete-${docId}`);
    setBannerMsg(null);
    try {
      const res = await fetch(`/api/vault/${docId}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to delete document");
      setGeneratedLink(null);
      const refreshed = await refreshDashboard();
      if (refreshed) {
        setBannerMsg({
          type: "ok",
          text: "Document removed from Family Documents.",
        });
      }
    } catch (err) {
      setBannerMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to delete document",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRequestShare(
    docId: string,
    docLabel: string,
    recipientLabel: string
  ) {
    setBusyId(`share-${docId}`);
    setBannerMsg(null);
    try {
      const res = await fetch("/api/vault/request-share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId: docId,
          recipientLabel,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not create share link");
      setGeneratedLink({
        url: json.approvalUrl,
        expiresAt: json.expiresAt,
        docLabel,
      });
      await refreshDashboard();
    } catch (err) {
      setBannerMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to generate link",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmKillSwitch() {
    const nextState = !data.family.kill_switch_active;
    setBusyId("kill-switch");
    setBannerMsg(null);
    try {
      const res = await fetch("/api/family/kill-switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          familyId: data.family.id,
          active: nextState,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update WhatsApp pause");
      const refreshed = await refreshDashboard();
      setShowKillModal(false);
      if (refreshed) {
        setBannerMsg({
          type: "ok",
          text: nextState
            ? `WhatsApp messages are now paused for ${data.family.name}.`
            : `WhatsApp messages resumed for ${data.family.name}.`,
        });
      }
    } catch (err) {
      setBannerMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to update WhatsApp pause",
      });
    } finally {
      setBusyId(null);
    }
  }

  const pendingVisits = data.medicalVisits.filter(
    (v) => v.verification_status === "pending_caregiver"
  );
  const resolvedVisits = data.medicalVisits.filter(
    (v) => v.verification_status !== "pending_caregiver"
  );

  return (
    <div className="min-h-screen bg-[#F5F7FB] text-[#181C22]">
      {/* Material 3 Top App Bar — compact on <sm mobile screens */}
      <header className="sticky top-0 z-20 border-b border-[#DCE2EC] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-3 py-2 sm:gap-3 sm:px-6 sm:py-3">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#DCE8FF] text-[#0B2A6B] shadow-xs sm:h-10 sm:w-10">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-[#181C22] sm:text-lg">
                {data.family.name}
              </h1>
              <p className="hidden text-xs font-medium text-[#525B69] sm:block">
                Saathi Caregiver Hub
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {!isUnseeded && (
              <>
                <button
                  type="button"
                  onClick={() => setShowFamilyModal(true)}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-[#DCE2EC] bg-[#EEF3F9] px-3 py-2 text-xs font-semibold text-[#181C22] transition hover:bg-[#E2EAF4] sm:px-3.5"
                >
                  <Users className="h-3.5 w-3.5 text-[#1A56DB]" aria-hidden="true" />
                  <span>Family ({data.members.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowKillModal(true)}
                  className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-2 text-xs font-semibold transition sm:px-3.5 ${
                    data.family.kill_switch_active
                      ? "border-[#BA1A1A] bg-[#BA1A1A] text-white hover:bg-[#991515]"
                      : "border-[#F4C7C7] bg-[#FDECEC] text-[#8C1D18] hover:bg-[#FADADA]"
                  }`}
                >
                  <Power className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sm:hidden">
                    {data.family.kill_switch_active ? "Resume WA" : "Pause WA"}
                  </span>
                  <span className="hidden sm:inline">
                    {data.family.kill_switch_active
                      ? "WhatsApp Paused — Resume"
                      : "Pause WhatsApp"}
                  </span>
                </button>
              </>
            )}

            {isLiveSignedIn && activeCaregiver ? (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="hidden items-center gap-1.5 whitespace-nowrap rounded-full border border-[#B4CCFA] bg-[#DCE8FF] px-3 py-1.5 text-xs font-semibold text-[#0B2A6B] sm:inline-flex">
                  <span>{activeCaregiver.canonicalName}</span>
                  <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-bold text-[#1A56DB]">
                    {SHORT_ROLE_LABELS[activeCaregiver.role] || activeCaregiver.role}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={handleSignOut}
                  aria-label="Sign out"
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-[#DCE2EC] bg-white px-3 py-2 text-xs font-semibold text-[#181C22] transition hover:bg-[#EEF3F9] disabled:opacity-50 sm:px-3.5"
                >
                  <LogOut className="h-3.5 w-3.5 text-[#525B69]" aria-hidden="true" />
                  <span className="hidden sm:inline">
                    {signingOut ? "Signing out..." : "Sign Out"}
                  </span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="hidden items-center gap-1 whitespace-nowrap rounded-full border border-[#FDE68A] bg-[#FEF3C7] px-3 py-1.5 text-[11px] font-semibold text-[#78350F] sm:inline-flex">
                  Preview Mode
                </span>
                <Link
                  href="/login"
                  className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#DCE2EC] bg-white px-3 py-2 text-xs font-semibold text-[#181C22] transition hover:bg-[#EEF3F9] sm:px-3.5"
                >
                  <LogIn className="h-3.5 w-3.5 text-[#525B69]" aria-hidden="true" />
                  Sign In
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {/* Preview Mode Honesty Banner */}
        {isPreview && (
          <div
            role="status"
            className="mb-5 flex items-start gap-3 rounded-2xl border border-[#FDE68A] bg-[#FEF9E7] px-4 py-3 text-xs text-[#78350F]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
            <p className="leading-relaxed">
              <strong>Preview Mode:</strong> Showing local sample data. Real ID files
              uploaded in this mode are <strong>NOT</strong> persisted to encrypted
              Supabase storage, and WhatsApp automations are simulated locally.
            </p>
          </div>
        )}

        {/* Global Status Toast */}
        {bannerMsg && (
          <div
            role={bannerMsg.type === "err" ? "alert" : "status"}
            aria-live="polite"
            className={`mb-5 flex items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-sm ${
              bannerMsg.type === "ok"
                ? "border-[#A7E2D4] bg-[#D7F3EC] text-[#0D4F45]"
                : bannerMsg.type === "warn"
                  ? "border-[#FDE68A] bg-[#FEF3C7] text-[#78350F]"
                  : "border-[#F4C7C7] bg-[#FDECEC] text-[#8C1D18]"
            }`}
          >
            <span>{bannerMsg.text}</span>
            <button
              type="button"
              onClick={() => setBannerMsg(null)}
              className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-black/5"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Unseeded Live DB Empty State */}
        {isUnseeded ? (
          <section className="rounded-3xl border border-[#DCE2EC] bg-white p-8 text-center shadow-xs">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DCE8FF] text-[#0B2A6B]">
              <Info className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-base font-bold text-[#181C22]">
              Family Workspace Has Not Been Seeded Yet
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-xs leading-relaxed text-[#525B69]">
              Your caregiver session is signed in, but the connected Supabase database
              currently has no family records. Seed your family via{" "}
              <code className="rounded bg-[#EEF3F9] px-1.5 py-0.5 text-[#0B2A6B]">
                supabase/seed_ring1_example.sql
              </code>{" "}
              and refresh this page to enable doctor visit verification, calendar
              scheduling, and document sharing.
            </p>
          </section>
        ) : (
          <>
            {/* M3 Tonal Filter Navigation Chips */}
            <nav
              role="tablist"
              aria-label="Dashboard sections"
              className="mb-6 flex flex-wrap gap-2"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === "queue"}
                onClick={() => handleSelectTab("queue")}
                className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition ${
                  tab === "queue"
                    ? pendingVisits.length > 0
                      ? "border-[#B45309] bg-[#FEF3C7] text-[#78350F] shadow-xs"
                      : "border-[#1B7A4A] bg-[#D7F5E3] text-[#0C4F2F] shadow-xs"
                    : "border-[#DCE2EC] bg-white text-[#525B69] hover:bg-[#EEF3F9]"
                }`}
              >
                <Stethoscope className="h-4 w-4" aria-hidden="true" />
                Doctor Visits
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    pendingVisits.length > 0
                      ? "bg-[#B45309] text-white"
                      : "bg-[#1B7A4A] text-white"
                  }`}
                >
                  {pendingVisits.length}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={tab === "calendar"}
                onClick={() => handleSelectTab("calendar")}
                className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition ${
                  tab === "calendar"
                    ? "border-[#1A56DB] bg-[#DCE8FF] text-[#0B2A6B] shadow-xs"
                    : "border-[#DCE2EC] bg-white text-[#525B69] hover:bg-[#EEF3F9]"
                }`}
              >
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                Calendar
                <span className="rounded-full bg-[#1A56DB]/15 px-2 py-0.5 text-[11px] font-bold text-[#0B2A6B]">
                  {data.calendarItems.length}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={tab === "vault"}
                onClick={() => handleSelectTab("vault")}
                className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition ${
                  tab === "vault"
                    ? "border-[#1B7A4A] bg-[#D7F5E3] text-[#0C4F2F] shadow-xs"
                    : "border-[#DCE2EC] bg-white text-[#525B69] hover:bg-[#EEF3F9]"
                }`}
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                Documents
                <span className="rounded-full bg-[#1B7A4A]/15 px-2 py-0.5 text-[11px] font-bold text-[#0C4F2F]">
                  {data.vaultDocuments.length}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={tab === "audit"}
                onClick={() => handleSelectTab("audit")}
                className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition ${
                  tab === "audit"
                    ? "border-[#475569] bg-[#E2E8F0] text-[#1E293B] shadow-xs"
                    : "border-[#DCE2EC] bg-white text-[#525B69] hover:bg-[#EEF3F9]"
                }`}
              >
                <History className="h-4 w-4" aria-hidden="true" />
                Activity
                <span className="rounded-full bg-black/10 px-2 py-0.5 text-[11px] font-bold">
                  {data.auditLog.length}
                </span>
              </button>
            </nav>

            {tab === "queue" && (
              <QueueTab
                pendingVisits={pendingVisits}
                resolvedVisits={resolvedVisits}
                calendarItems={data.calendarItems}
                familyTimezone={data.family.family_timezone}
                busyId={busyId}
                onVerifyVisit={handleVerifyVisit}
              />
            )}

            {tab === "calendar" && (
              <CalendarTab
                calendarItems={data.calendarItems}
                members={data.members}
                busyId={busyId}
                onAddEvent={handleAddEvent}
                onUpdateEvent={handleUpdateEvent}
                onCancelEvent={handleCancelEvent}
              />
            )}

            {tab === "vault" && (
              <VaultTab
                isPreview={isPreview}
                vaultDocuments={data.vaultDocuments}
                pendingVaultTokens={data.pendingVaultTokens}
                members={data.members}
                busyId={busyId}
                generatedLink={generatedLink}
                onUploadDocument={handleVaultUpload}
                onDeleteDocument={handleDeleteDocument}
                onRequestShare={handleRequestShare}
              />
            )}

            {tab === "audit" && <AuditTab auditLog={data.auditLog} />}
          </>
        )}
      </main>

      <FamilyModal
        open={showFamilyModal}
        family={data.family}
        members={data.members}
        onClose={() => setShowFamilyModal(false)}
      />

      <KillSwitchModal
        open={showKillModal}
        isPreview={isPreview}
        killSwitchActive={data.family.kill_switch_active}
        busy={busyId === "kill-switch"}
        onClose={() => setShowKillModal(false)}
        onConfirm={handleConfirmKillSwitch}
      />
    </div>
  );
}
