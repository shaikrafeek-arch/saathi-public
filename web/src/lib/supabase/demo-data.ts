import type { DashboardPayload } from "./types";

const FAMILY_ID = "11111111-1111-4111-8111-111111111111";

export function createInitialPreviewState(): DashboardPayload {
  return {
    mode: "preview",
    supabaseConfigured: false,
    serviceRoleConfigured: false,
    family: {
      id: FAMILY_ID,
      name: "Shaik Family",
      family_timezone: "Asia/Kolkata",
      admin_timezone: "Asia/Tokyo",
      kill_switch_active: false,
      created_at: "2026-12-01T09:00:00.000Z",
    },
    members: [
      {
        id: "m-zoya",
        family_id: FAMILY_ID,
        canonical_name: "Zoya",
        role: "co_admin",
        masked_phone: "•••• 0002",
        timezone: "Asia/Kolkata",
        preferred_language: "dakhini",
        phonetic_aliases: ["zoya", "baji", "beti"],
        opted_out: false,
        pause_until: null,
      },
      {
        id: "m-bilal",
        family_id: FAMILY_ID,
        canonical_name: "Bilal",
        role: "care_circle",
        masked_phone: "•••• 0003",
        timezone: "Asia/Kolkata",
        preferred_language: "english",
        phonetic_aliases: ["bilal", "chote", "chota"],
        opted_out: false,
        pause_until: null,
      },
      {
        id: "m-imran",
        family_id: FAMILY_ID,
        canonical_name: "Imran",
        role: "admin",
        masked_phone: "•••• 0001",
        timezone: "Asia/Tokyo",
        preferred_language: "english",
        phonetic_aliases: ["imran", "rafeek", "bade"],
        opted_out: false,
        pause_until: null,
      },
      {
        id: "m-ammi",
        family_id: FAMILY_ID,
        canonical_name: "Ammi",
        role: "parent",
        masked_phone: "•••• 0005",
        timezone: "Asia/Kolkata",
        preferred_language: "dakhini",
        phonetic_aliases: ["ammi", "amma"],
        opted_out: false,
        pause_until: null,
      },
      {
        id: "m-baba",
        family_id: FAMILY_ID,
        canonical_name: "Baba",
        role: "parent",
        masked_phone: "•••• 0004",
        timezone: "Asia/Kolkata",
        preferred_language: "dakhini",
        phonetic_aliases: ["baba", "abba"],
        opted_out: false,
        pause_until: null,
      },
    ],
    medicalVisits: [
      {
        id: "v-101",
        family_id: FAMILY_ID,
        patient_member_id: "m-baba",
        patient_name: "Baba",
        visit_date: "2026-12-02",
        doctor_name: "Cardio Checkup",
        hospital_name: "Lakya Hospital, Demo City",
        prescriptions_verbatim: [
          "BP slightly elevated on visit slip; follow-up after 3 months",
        ],
        lab_values_verbatim: ["Verbal follow-up window: 3 mahine baad aana"],
        diff_summary: {
          visit_1_date: "2026-09-02",
          visit_1_summary: "BP reading borderline; asked to monitor at home",
          visit_2_summary: "BP reading mildly higher; asked for 3-month review",
          booking_note: "Needs clinic slot booking ~14 days before 2 Mar 2027",
          follow_up_window: "2 Mar 2027 (T-14d booking prompt)",
        },
        dakhini_recap_script:
          "Baba ka Lakya Hospital checkup note kar liya hai. Doctor ne 3 mahine baad review bola hai — booking date ke 14 din pehle yaad dilaunga.",
        verification_status: "pending_caregiver",
        verified_by_member_id: null,
        verified_at: null,
        created_at: "2026-12-02T12:47:52.000Z",
      },
      {
        id: "v-102",
        family_id: FAMILY_ID,
        patient_member_id: "m-ammi",
        patient_name: "Ammi",
        visit_date: "2026-12-02",
        doctor_name: "Dr. Prasad Reddy",
        hospital_name: "Demo City Ortho Clinic",
        prescriptions_verbatim: ["Knee X-ray normal; review after 2 months"],
        lab_values_verbatim: ["X-ray report: normal alignment"],
        diff_summary: {
          visit_1_date: "2026-10-01",
          visit_1_summary: "Knee stiffness reported before X-ray",
          visit_2_summary: "X-ray normal; review in 2 months",
          booking_note: "Follow-up window 2 Feb 2027 (needs booking)",
          follow_up_window: "2 Feb 2027",
        },
        dakhini_recap_script:
          "Ammi ke knees ka X-ray normal aaya hai. Dr. Prasad Reddy ne 2 Feb 2027 ke aas-paas review ke liye bulaya hai.",
        verification_status: "verified",
        verified_by_member_id: "m-zoya",
        verified_at: "2026-12-02T13:15:00.000Z",
        created_at: "2026-12-02T12:56:21.000Z",
      },
    ],
    calendarItems: [
      {
        id: "c-201",
        family_id: FAMILY_ID,
        subject_member_id: "m-imran",
        subject_name: "Imran",
        intent_type: "family_event",
        event_type: "travel",
        title: "Imran India Flight (Tokyo → Delhi → Bangalore)",
        host_or_doctor: "Imran",
        venue: "Kempegowda International Airport",
        city: "Bangalore",
        event_date: "2026-12-17",
        event_time: "20:00",
        date_certainty: "booked_slot",
        visibility: "family",
        status: "confirmed",
        confidence: 0.96,
        created_at: "2026-12-03T13:59:38.000Z",
      },
      {
        id: "c-202",
        family_id: FAMILY_ID,
        subject_member_id: "m-bilal",
        subject_name: "Bilal",
        intent_type: "family_reminder",
        event_type: "pickup",
        title: "Bilal to pick up Imran at Bangalore Airport",
        host_or_doctor: "Bilal",
        venue: "Bangalore Airport Arrivals",
        city: "Bangalore",
        event_date: "2026-12-18",
        event_time: "00:30",
        date_certainty: "booked_slot",
        visibility: "family",
        status: "confirmed",
        confidence: 0.94,
        created_at: "2026-12-03T14:01:55.000Z",
      },
      {
        id: "c-203",
        family_id: FAMILY_ID,
        subject_member_id: "m-ammi",
        subject_name: "Ammi",
        intent_type: "family_event",
        event_type: "surprise",
        title: "Ammi & Baba Wedding Anniversary Dinner Plan",
        host_or_doctor: "Zoya, Bilal & Imran",
        venue: "Home Chai-Time Gathering",
        city: "Demo City",
        event_date: "2026-12-20",
        event_time: "19:30",
        date_certainty: "booked_slot",
        visibility: "caregivers_only",
        status: "tentative",
        confidence: 0.99,
        created_at: "2026-12-03T14:15:00.000Z",
      },
      {
        id: "c-204",
        family_id: FAMILY_ID,
        subject_member_id: "m-baba",
        subject_name: "Baba",
        intent_type: "medical_followup",
        event_type: "appointment",
        title: "Cardiology 3-Month Follow-Up Window",
        host_or_doctor: "Lakya Hospital",
        venue: "Lakya Hospital",
        city: "Demo City",
        event_date: "2027-03-02",
        event_time: null,
        date_certainty: "needs_booking",
        visibility: "family",
        status: "unconfirmed",
        confidence: 0.91,
        created_at: "2026-12-02T12:47:52.000Z",
      },
    ],
    vaultDocuments: [
      {
        id: "d-301",
        family_id: FAMILY_ID,
        owner_member_id: "m-ammi",
        owner_name: "Ammi",
        doc_type: "masked_aadhaar",
        is_masked: true,
        storage_path: `${FAMILY_ID}/m-ammi/masked_aadhaar_demo.pdf`,
        expiry_date: null,
        expiring_within_6m: false,
        is_demo: true,
        created_at: "2026-12-01T10:00:00.000Z",
      },
      {
        id: "d-302",
        family_id: FAMILY_ID,
        owner_member_id: "m-baba",
        owner_name: "Baba",
        doc_type: "insurance_op_card",
        is_masked: true,
        storage_path: `${FAMILY_ID}/m-baba/arogyasri_op_card_demo.pdf`,
        expiry_date: "2027-03-15",
        expiring_within_6m: true,
        is_demo: true,
        created_at: "2026-12-01T10:05:00.000Z",
      },
      {
        id: "d-303",
        family_id: FAMILY_ID,
        owner_member_id: "m-baba",
        owner_name: "Baba",
        doc_type: "passport",
        is_masked: true,
        storage_path: `${FAMILY_ID}/m-baba/passport_masked_demo.pdf`,
        expiry_date: "2029-11-20",
        expiring_within_6m: false,
        is_demo: true,
        created_at: "2026-12-01T10:10:00.000Z",
      },
    ],
    pendingVaultTokens: [],
    auditLog: [
      {
        id: "a-401",
        family_id: FAMILY_ID,
        actor_name: "Zoya",
        action_type: "visit_verified",
        target_table: "medical_visits",
        target_id: "v-102",
        metadata: { patient: "Ammi", note: "Released Dr. Prasad Reddy summary to Ammi & Baba" },
        created_at: "2026-12-02T13:15:00.000Z",
      },
      {
        id: "a-402",
        family_id: FAMILY_ID,
        actor_name: "Imran",
        action_type: "surprise_event_created",
        target_table: "calendar_items",
        target_id: "c-203",
        metadata: { visibility: "caregivers_only", hidden_from_parents: true },
        created_at: "2026-12-03T14:15:00.000Z",
      },
    ],
  };
}

const globalForPreview = globalThis as unknown as {
  __saathiPreviewState?: DashboardPayload;
  __saathiPreviewParentTokenHash?: string | null;
  __saathiPreviewTokens?: Map<
    string,
    {
      id: string;
      document_id: string;
      recipient_label: string;
      status: "pending" | "approved" | "denied" | "expired";
      expires_at: string;
      owner_name: string;
      doc_type: string;
    }
  >;
};

export function getPreviewStore(): DashboardPayload {
  if (!globalForPreview.__saathiPreviewState) {
    globalForPreview.__saathiPreviewState = createInitialPreviewState();
  }
  return globalForPreview.__saathiPreviewState;
}

export function getPreviewParentTokenHash(): string | null {
  return globalForPreview.__saathiPreviewParentTokenHash ?? null;
}

export function setPreviewParentTokenHash(hash: string | null): void {
  globalForPreview.__saathiPreviewParentTokenHash = hash;
}

export function getPreviewTokenMap() {
  if (!globalForPreview.__saathiPreviewTokens) {
    globalForPreview.__saathiPreviewTokens = new Map();
  }
  return globalForPreview.__saathiPreviewTokens;
}
