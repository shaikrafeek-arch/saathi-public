"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  HeartHandshake,
  PauseCircle,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  Stethoscope,
  Volume2,
  WifiOff,
} from "lucide-react";
import type { ParentPwaPayload } from "@/app/api/parent/route";

const STORAGE_KEY = "saathi_parent_token";
const SNAPSHOT_KEY = "saathi_parent_last_snapshot";
const TEXT_SCALE_KEY = "saathi_parent_text_scale";

interface CachedSnapshot {
  payload: ParentPwaPayload;
  savedAt: string;
}

interface ParentPwaClientProps {
  initialToken: string;
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function formatHumanDate(iso: string | null | undefined): string {
  const raw = (iso || "").trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return raw || "Jaldi batayenge";
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const mon = MONTHS[monthIdx] || match[2];
  return `${day} ${mon} ${year}`;
}

function formatHumanTime(rawTime: string | null | undefined): string {
  const raw = (rawTime || "").trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return raw;
  const hour24 = Number(match[1]);
  const minute = match[2];
  if (Number.isNaN(hour24)) return raw;
  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${minute} ${period}`;
}

function formatSavedTimestampIst(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(parsed);
}

function readCachedSnapshot(): CachedSnapshot | null {
  try {
    const raw = window.localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedSnapshot;
    if (parsed && parsed.payload && typeof parsed.savedAt === "string") {
      return parsed;
    }
  } catch {
    // Ignore storage/parse errors
  }
  return null;
}

export function ParentPwaClient({ initialToken }: ParentPwaClientProps) {
  const [payload, setPayload] = useState<ParentPwaPayload | null>(null);
  const [offlineSavedAt, setOfflineSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<"auth" | "network" | null>(null);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [largeText, setLargeText] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setSpeechSupported(
      "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined"
    );
    try {
      if (window.localStorage.getItem(TEXT_SCALE_KEY) === "large") {
        setLargeText(true);
      }
    } catch {
      // Ignore storage errors
    }

    return () => {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  function toggleTextScale(nextLarge: boolean) {
    setLargeText(nextLarge);
    try {
      window.localStorage.setItem(TEXT_SCALE_KEY, nextLarge ? "large" : "normal");
    } catch {
      // Ignore storage errors
    }
  }

  const loadParentData = useCallback(
    async (isManualRetry = false) => {
      if (isManualRetry) {
        setRetrying(true);
      } else {
        setLoading(true);
      }
      setError(null);
      setErrorKind(null);

      let activeToken = initialToken.trim();
      try {
        if (!activeToken) {
          activeToken = window.localStorage.getItem(STORAGE_KEY)?.trim() ?? "";
        }
      } catch {
        // Ignore storage restrictions in private browsing
      }

      try {
        const headers: Record<string, string> = {};
        if (activeToken) {
          headers["x-saathi-parent-token"] = activeToken;
        }

        const res = await fetch("/api/parent", {
          method: "GET",
          headers,
          credentials: "same-origin",
          cache: "no-store",
        });

        let body: (ParentPwaPayload & { error?: string }) | null = null;
        try {
          body = (await res.json()) as ParentPwaPayload & { error?: string };
        } catch {
          body = null;
        }

        if (!res.ok || !body) {
          if (res.status === 401) {
            try {
              window.localStorage.removeItem(STORAGE_KEY);
              window.localStorage.removeItem(SNAPSHOT_KEY);
            } catch {
              // Ignore
            }
            setPayload(null);
            setOfflineSavedAt(null);
            setErrorKind("auth");
            setError(
              body?.error ||
                "Apne family caregivers ka bheja hua khaas Saathi link kholein taaki yeh phone set ho sake."
            );
            return;
          }

          const cached = readCachedSnapshot();
          if (cached) {
            setPayload(cached.payload);
            setOfflineSavedAt(cached.savedAt);
          }
          setErrorKind("network");
          setError(
            "Abhi naye updates load nahi ho sake. Internet check kar ke dobara koshish karein."
          );
          return;
        }

        try {
          if (activeToken) {
            window.localStorage.setItem(STORAGE_KEY, activeToken);
          }
          window.localStorage.setItem(
            SNAPSHOT_KEY,
            JSON.stringify({
              payload: body,
              savedAt: new Date().toISOString(),
            } satisfies CachedSnapshot)
          );
        } catch {
          // Ignore storage quota / private mode
        }

        if (typeof window !== "undefined" && window.location.search) {
          try {
            window.history.replaceState(null, "", "/parent");
          } catch {
            // Ignore history restrictions
          }
        }

        setPayload(body);
        setOfflineSavedAt(null);
        setError(null);
        setErrorKind(null);
      } catch {
        const cached = readCachedSnapshot();
        if (cached) {
          setPayload(cached.payload);
          setOfflineSavedAt(cached.savedAt);
        }
        setErrorKind("network");
        setError("Internet connection check karein aur dobara koshish karein.");
      } finally {
        setLoading(false);
        setRetrying(false);
      }
    },
    [initialToken]
  );

  useEffect(() => {
    void loadParentData(false);
  }, [loadParentData]);

  function handleSpeakSummary() {
    if (!speechSupported || typeof window === "undefined" || !payload) {
      return;
    }

    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }

    const parts: string[] = [
      `Assalamu Alaikum. Aaj ${payload.todayFormattedIst} hai.`,
    ];

    if (payload.prepBriefs.length > 0) {
      parts.push(
        `Aane wala doctor visit: ${payload.prepBriefs[0].subjectName} ke liye ${payload.prepBriefs[0].title}. ${payload.prepBriefs[0].dakhiniCue}`
      );
    } else if (payload.upcomingEvents.length > 0) {
      const nextEvent = payload.upcomingEvents[0];
      const dateSpoken = nextEvent.event_date
        ? `, ${formatHumanDate(nextEvent.event_date)} ko`
        : "";
      const timeSpoken = nextEvent.event_time
        ? `, ${formatHumanTime(nextEvent.event_time)} par`
        : "";
      parts.push(`Agla family schedule: ${nextEvent.title}${dateSpoken}${timeSpoken}.`);
    } else {
      parts.push("Sab theek hai. Aaj koi urgent hospital ya calendar reminder nahi hai.");
    }

    if (payload.verifiedVisits[0]?.dakhini_recap_script) {
      parts.push(payload.verifiedVisits[0].dakhini_recap_script);
    }

    const utterance = new SpeechSynthesisUtterance(parts.join(" "));
    const voices = window.speechSynthesis.getVoices?.() || [];
    const preferredVoice =
      voices.find((v) => v.lang.toLowerCase().startsWith("hi-in")) ||
      voices.find((v) => v.lang.toLowerCase().startsWith("hi")) ||
      voices.find((v) => v.lang.toLowerCase().startsWith("en-in"));
    if (preferredVoice) {
      utterance.voice = preferredVoice;
      utterance.lang = preferredVoice.lang;
    } else {
      utterance.lang = "hi-IN";
    }
    utterance.rate = 0.9;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }

  const bodyText = largeText ? "text-xl leading-relaxed" : "text-lg leading-relaxed";
  const subText = largeText ? "text-lg leading-relaxed" : "text-base leading-relaxed";
  const metaText = largeText ? "text-base" : "text-[15px]";
  const sectionHeading = largeText ? "text-2xl font-bold" : "text-xl font-bold";
  const cardHeading = largeText ? "text-2xl font-bold" : "text-xl font-bold";

  return (
    <main className="min-h-screen bg-[#F8F7F4] px-4 py-6 text-[#181C22]">
      <div className="mx-auto max-w-xl space-y-5">
        <header className="rounded-3xl bg-[#0B5D75] p-6 text-white shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-[#E0F7FA]">
                Saathi Family Companion
              </p>
              <h1 className={`mt-1 font-bold tracking-tight ${largeText ? "text-3xl" : "text-2xl"}`}>
                {payload ? payload.familyName : "Saathi Family"}
              </h1>
              <p className="mt-1 text-base text-[#F0FDFA]">
                {payload ? payload.todayFormattedIst : "1-Tap Family Care View"}
              </p>
            </div>
            <HeartHandshake className="h-10 w-10 shrink-0 text-amber-300" aria-hidden="true" />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <div
              className="inline-flex items-center gap-1 rounded-2xl bg-white/15 p-1"
              role="group"
              aria-label="Text size"
            >
              <button
                type="button"
                aria-pressed={!largeText}
                onClick={() => toggleTextScale(false)}
                className={`min-h-11 min-w-11 cursor-pointer rounded-xl px-3.5 text-base font-bold transition ${
                  !largeText
                    ? "bg-white text-[#0B5D75]"
                    : "text-white hover:bg-white/10"
                }`}
              >
                A
              </button>
              <button
                type="button"
                aria-pressed={largeText}
                onClick={() => toggleTextScale(true)}
                className={`min-h-11 min-w-11 cursor-pointer rounded-xl px-3.5 text-lg font-bold transition ${
                  largeText
                    ? "bg-white text-[#0B5D75]"
                    : "text-white hover:bg-white/10"
                }`}
              >
                A+
              </button>
            </div>

            {payload && (
              <button
                type="button"
                disabled={retrying}
                onClick={() => void loadParentData(true)}
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-2xl bg-white/15 px-4 text-[15px] font-semibold text-white transition hover:bg-white/25 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-4 w-4 ${retrying ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                {retrying ? "Updating..." : "Refresh"}
              </button>
            )}
          </div>

          {payload && speechSupported && (
            <button
              type="button"
              aria-pressed={speaking}
              onClick={handleSpeakSummary}
              className="mt-4 flex min-h-[56px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-white px-5 py-4 text-lg font-bold text-[#0B5D75] shadow-sm transition hover:bg-[#ECFEFF]"
            >
              <Volume2 className="h-6 w-6 shrink-0" aria-hidden="true" />
              {speaking
                ? "Awaaz Band Karein (Stop)"
                : "Sunne Ke Liye Dabayein (Hear Today's Summary)"}
            </button>
          )}
        </header>

        {loading && (
          <section
            role="status"
            aria-live="polite"
            className={`rounded-3xl border border-[#D1D5DB] bg-white p-6 text-center text-[#374151] ${bodyText}`}
          >
            Aapke family updates load ho rahe hain...
          </section>
        )}

        {!loading && errorKind === "network" && error && (
          <section
            role="alert"
            aria-live="polite"
            className="space-y-3 rounded-3xl border-2 border-amber-400 bg-amber-50 p-6 text-amber-950"
          >
            <div className="flex items-start gap-3">
              <WifiOff className="mt-1 h-6 w-6 shrink-0 text-amber-900" aria-hidden="true" />
              <div>
                <h2 className={sectionHeading}>Internet Connected Nahi Hai</h2>
                <p className={`mt-1 text-amber-950 ${subText}`}>{error}</p>
                {offlineSavedAt && (
                  <p className={`mt-1.5 font-semibold text-amber-900 ${metaText}`}>
                    Offline — Last Updated {formatSavedTimestampIst(offlineSavedAt)} IST
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              disabled={retrying}
              onClick={() => void loadParentData(true)}
              className="flex min-h-[54px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0B5D75] px-5 py-3.5 text-lg font-bold text-white shadow-sm transition hover:bg-[#08475A] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-5 w-5 ${retrying ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              {retrying ? "Koshish Ho Rahi Hai..." : "Dobara Koshish Karein (Try Again)"}
            </button>
          </section>
        )}

        {!loading && errorKind === "auth" && error && (
          <section
            role="alert"
            aria-live="polite"
            className="space-y-3 rounded-3xl border-2 border-amber-300 bg-amber-50 p-6"
          >
            <h2 className={`${sectionHeading} text-amber-950`}>
              Family Link Zaroori Hai (Family Link Needed)
            </h2>
            <p className={`${bodyText} text-amber-950`}>{error}</p>
            <button
              type="button"
              disabled={retrying}
              onClick={() => void loadParentData(true)}
              className="flex min-h-[54px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0B5D75] px-5 py-3.5 text-lg font-bold text-white shadow-sm transition hover:bg-[#08475A] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-5 w-5 ${retrying ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Dobara Check Karein (Try Again)
            </button>
          </section>
        )}

        {payload?.killSwitchActive && (
          <section
            role="status"
            className="flex items-start gap-3 rounded-3xl border-2 border-amber-300 bg-amber-50 p-5 text-amber-950"
          >
            <PauseCircle className="mt-1 h-7 w-7 shrink-0 text-amber-800" aria-hidden="true" />
            <div>
              <h2 className={cardHeading}>Messages Ruke Hue Hain (Reminders Paused)</h2>
              <p className={`mt-1 ${subText}`}>
                Caregivers ne abhi automated WhatsApp messages roke hue hain. Aapke verified doctor notes neeche safe hain.
              </p>
            </div>
          </section>
        )}

        {payload && payload.prepBriefs.length > 0 && (
          <section className="space-y-3">
            <div>
              <h2 className={`${sectionHeading} text-[#181C22]`}>
                Doctor Visit Ki Tayari ({payload.prepBriefs.length})
              </h2>
              <p className={`${metaText} text-[#374151]`}>Doctor Visit Prep</p>
            </div>
            {payload.prepBriefs.map((brief) => (
              <article
                key={brief.calendarItemId}
                className="space-y-3 rounded-3xl border-2 border-[#0B5D75]/40 bg-white p-5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span
                      className={`inline-block rounded-full bg-[#E0F2FE] px-3.5 py-1 font-bold text-[#0B5D75] ${metaText}`}
                    >
                      {brief.timeLabel}
                    </span>
                    <h3 className={`mt-2 text-[#181C22] ${cardHeading}`}>
                      {brief.subjectName}: {brief.title}
                    </h3>
                    {brief.locationLabel && (
                      <p className={`mt-1 text-[#374151] ${subText}`}>
                        {brief.locationLabel}
                      </p>
                    )}
                  </div>
                  <Stethoscope className="h-7 w-7 shrink-0 text-[#0B5D75]" aria-hidden="true" />
                </div>

                <p className={`rounded-2xl bg-[#F8F7F4] p-4 text-[#181C22] ${bodyText}`}>
                  {brief.dakhiniCue}
                </p>

                <ul className={`list-disc space-y-2 pl-6 text-[#1F2937] ${subText}`}>
                  {brief.prepQuestions.map((q) => (
                    <li key={q}>{q}</li>
                  ))}
                </ul>
              </article>
            ))}
          </section>
        )}

        {payload && (
          <section className="space-y-3">
            <div className="flex items-center gap-2.5">
              <Calendar className="h-6 w-6 shrink-0 text-[#0B5D75]" aria-hidden="true" />
              <div>
                <h2 className={`${sectionHeading} text-[#181C22]`}>Aane Wale Din</h2>
                <p className={`${metaText} text-[#374151]`}>Upcoming Schedule</p>
              </div>
            </div>

            {payload.upcomingEvents.length === 0 ? (
              <div className={`rounded-3xl border border-[#D1D5DB] bg-white p-6 text-[#1F2937] ${bodyText}`}>
                Sab theek hai — abhi koi upcoming hospital ya family reminder scheduled nahi hai.
              </div>
            ) : (
              <div className="space-y-3">
                {payload.upcomingEvents.map((ev) => (
                  <article
                    key={ev.id}
                    className="rounded-3xl border border-[#D1D5DB] bg-white p-5 shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`rounded-full bg-[#E0F2FE] px-3.5 py-1 font-bold text-[#0B5D75] ${metaText}`}
                      >
                        {formatHumanDate(ev.event_date)}
                        {ev.event_time ? ` · ${formatHumanTime(ev.event_time)}` : ""}
                      </span>
                      <span className={`font-semibold text-[#374151] ${metaText}`}>
                        {ev.subject_name}
                      </span>
                    </div>
                    <h3 className={`mt-2.5 text-[#181C22] ${cardHeading}`}>{ev.title}</h3>
                    {(ev.venue || ev.city) && (
                      <p className={`mt-1 text-[#374151] ${subText}`}>
                        {[ev.venue, ev.city].filter(Boolean).join(", ")}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {payload && (
          <section className="space-y-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-6 w-6 shrink-0 text-emerald-800" aria-hidden="true" />
              <div>
                <h2 className={`${sectionHeading} text-[#181C22]`}>
                  Doctor Ki Verified Baatein
                </h2>
                <p className={`${metaText} text-[#374151]`}>Verified Doctor Notes</p>
              </div>
            </div>

            {payload.verifiedVisits.length === 0 ? (
              <div className={`rounded-3xl border border-[#D1D5DB] bg-white p-6 text-[#1F2937] ${bodyText}`}>
                Caregivers ke check karne ke baad verified doctor notes yahan dikhengi.
              </div>
            ) : (
              <div className="space-y-3">
                {payload.verifiedVisits.map((visit) => (
                  <article
                    key={visit.id}
                    className="space-y-3 rounded-3xl border border-emerald-300 bg-white p-5 shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`font-bold text-emerald-900 ${subText}`}>
                        {visit.patient_name} · {formatHumanDate(visit.visit_date)}
                      </span>
                      <span
                        className={`rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-900 ${metaText}`}
                      >
                        Caregiver Verified
                      </span>
                    </div>
                    {(visit.doctor_name || visit.hospital_name) && (
                      <p className={`font-medium text-[#374151] ${subText}`}>
                        {[visit.doctor_name, visit.hospital_name].filter(Boolean).join(" · ")}
                      </p>
                    )}
                    {visit.dakhini_recap_script && (
                      <p className={`rounded-2xl bg-[#F8F7F4] p-4 text-[#181C22] ${bodyText}`}>
                        {visit.dakhini_recap_script}
                      </p>
                    )}
                    {visit.prescriptions_verbatim.length > 0 && (
                      <ul className={`list-disc space-y-1.5 pl-6 text-[#1F2937] ${subText}`}>
                        {visit.prescriptions_verbatim.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        <footer className="space-y-4">
          <a
            href="tel:108"
            className="flex min-h-[58px] w-full items-center justify-between gap-3 rounded-3xl border-2 border-[#FCA5A5] bg-[#FEF2F2] px-5 py-4 text-[#991B1B] shadow-xs transition hover:bg-[#FEE2E2]"
          >
            <div className="flex items-center gap-3">
              <PhoneCall className="h-6 w-6 shrink-0" aria-hidden="true" />
              <div>
                <p className="text-lg font-bold leading-snug">
                  Emergency? 108 Par Call Karein
                </p>
                <p className="text-[15px] font-medium text-[#7F1D1D]">
                  Medical Emergency (India) — Tap to Call 108
                </p>
              </div>
            </div>
            <span className="rounded-full bg-[#991B1B] px-3.5 py-1.5 text-base font-bold text-white">
              108
            </span>
          </a>

          <div className={`space-y-2 rounded-3xl border border-[#D1D5DB] bg-white p-5 text-[#374151] ${metaText}`}>
            <p className="text-base font-bold text-[#181C22]">
              Home Screen Par 1-Tap Shortcut Banayein
            </p>
            <p className="leading-relaxed">
              iPhone Safari: <strong>Share</strong> → <strong>Add to Home Screen</strong>.
              Android Chrome: <strong>Menu (⋮)</strong> → <strong>Add to Home screen</strong>.
            </p>
            {payload && payload.caregiverNames.length > 0 && (
              <p className="pt-1 font-medium text-[#1F2937]">
                Care Circle: {payload.caregiverNames.join(", ")}
              </p>
            )}
          </div>
        </footer>
      </div>
    </main>
  );
}
