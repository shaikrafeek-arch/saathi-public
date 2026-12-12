# Saathi — Complete Project Handover Brief (Stage 1 Live — Shaik Family)

Use this document to orient any new local or cloud agent/session with zero lost context.

---

## 1. Mission, Personas & Current Live Scope (v1.1)

- **Primary Goal:** Operate **Saathi** for **Shaik Family** (Imran's 5-person family pilot) on a **₹0/month stack**, proving the **Commercial Diaspora Eldercare SaaS** model (`US$12–15/mo` NRI/migrant-child subscription vs. ₹1,999+/mo human agencies; **VisitLoop** = core willingness-to-pay driver; wedding cards, `family_query`, Elder Scam Shield, and Mini-Vault = weekly habit hooks).
- **Channel Decision:** Strictly **WhatsApp-first** for Ammi and Baba (Telegram deliberately skipped due to elder scam exposure), paired with an invite-only Material 3 **Next.js Caregiver Dashboard & Locked Mini-Vault** live at `https://your-saathi-app.vercel.app`.
- **Core Job to Be Done (JTBD):** *"When something is coming up for Ammi and Baba—a doctor follow-up, a family event, a needed ID copy, or a suspicious forward—handle it in their own Dakhini voice or forwarded photo with safe human approval, and keep both distant and local siblings in the loop so nothing slips and everyone knows when to call."*
- **Personas (Shaik Family — 5 Members):**
  1. **Imran (Primary Coordinator / Admin — Dashboard + WhatsApp):** Lives in Tokyo (`Asia/Tokyo`, JST). Admin on both WhatsApp (`alertPriority: 3`) and the Vercel Web Dashboard (Email Link auth verified live).
  2. **Bilal (`chote`, Distant Caregiver — Dashboard + WhatsApp):** Brother working in Bangalore (`Asia/Kolkata`, IST). Verified in Meta Developers + invited & linked on the Vercel Web Dashboard (`role: care_circle`); priority-2 WhatsApp alerts.
  3. **Zoya (Local Caregiver — WhatsApp-Only Operator):** Lives in Demo City (`Asia/Kolkata`, IST) near Ammi & Baba. Priority-1 (`alertPriority: 1`) WhatsApp alerts, calm Tier-2 health check-ins, and WhatsApp `APPROVE`/`REJECT` (intentionally omitted from Web Dashboard sign-in).
  4. **Ammi & Baba (Co-Primary End Users — WhatsApp Voice-First):** Live in Demo City, AP (`Asia/Kolkata`, IST). Speak **Dakhini (Deccani Urdu)** mixed with Telugu & English; receive automatic playable Dakhini voice-note replies (`wf-saathi-voice`).

### Live Capabilities (FR1–FR7)
- **FR1 — Voice, Image & PDF Intake:** WhatsApp 1:1 Dakhini–Telugu–English voice notes, wedding cards, clinic slips, and PDFs processed natively via **Gemini 2.5 Flash** + **Gemini 4 Hydrogen** (`wamid` deduplication + 5-member phone allowlist + guest RSVP number stripping).
- **FR2 — Family Memory, ±3-Day Overlap Detection & Directed Reminders:** `saathi_family_memory` & `saathi_events` power nickname resolution (`chote` = Bilal), grounded `family_query` Q&A separated from `general_chat`, automatic **±3-day schedule overlap/conflict callouts**, and **directed family reminders** (*"Remind Bilal/Imran/Zoya..."*).
- **FR3 — Stage-2 Verifier & Auto Parent Voice Replies:** Deterministic date math (0 ms) + Stage-2 Fresh-Context Verifier (`Gemini 4 Hydrogen`); crisp digit + month-name date formatting (`2 Feb 2027`); automatic playable WhatsApp audio replies for Ammi & Baba (`wf-saathi-voice` via OpenAI `tts-1` `nova` 0.95x MP3 in Stage 1; Gemini Flash TTS OGG/OPUS targeted in Stage 2).
- **FR4 — Daily Reminders, Sunday Chai-Time & Opt-Out/Quiet Hours:** Daily 8:30 AM IST reminders + **T-24h VisitLoop Prep Brief** (`u00Wn22G7RJdg2pZ`) + Sunday 4:00 PM IST Chai-Time digest (`ev1kESuDjXD8mOc6`); pre-LLM `stop`/`bas karo`/`aapu` & `pause today`; timezone quiet hours (21:00–07:00 IST / 23:00–07:00 JST, bypassed only for Urgent 108); all 3 Meta Utility templates (`saathi_caregiver_alert|en`, `saathi_daily_reminder|en`, `saathi_sunday_digest|en`) **Active & Live** in n8n.
- **FR5 — VisitLoop T-24h Prep, Diff, Parent PWA & Surprise Mode:** T-24h VisitLoop Prep Brief (n8n + Dashboard QueueTab + `/parent`) + Visit #1→#2 longitudinal diff + `[Verify & Share]` holds (WhatsApp `APPROVE`/`REJECT` via `CxT1pphO2kH2yIPw` and Dashboard Doctor Visits tab); **Tier-2 Calm `💛 Health Check-In`** (`health_checkin`) for mild unwellness without false 108 alarms; Imran + Bilal Dashboard Calendar (with edit/cancel); zero-login **1-Button Parent Web/PWA (`/parent`)** via revocable SHA-256 token; DB-enforced Caregiver-Only Surprise Mode (`security_invoker` + `/api/parent` filtering).
- **FR6 — Elder Scam Shield:** Sandboxed zero-tool **Gemini 4 Hydrogen** classifier + expanded English/Dakhini/Telugu scam regex (`khata band`, `paise bhejo`, `code batao`, `bank se`, `police`, `arrest`) + `scam_forward` routing + jargon-free Dakhini warning + caregiver alerts.
- **FR7 — Locked Family Document Mini-Vault:** Private Mumbai Storage bucket `saathi-vault` (`public: false`, 10 MB PDF/JPEG/PNG/WebP) with **7 doc types** (`masked_aadhaar`, `pan`, `passport`, `insurance_op_card`, `voter_id`, `driving_licence`, `other`), drag-and-drop upload & delete in Vercel Dashboard, zero ID numbers in DB, zero AI access, authenticated 15-min single-use approval gate (`claim_vault_approval_token` locked to `service_role`), 5-min signed URLs, append-only `audit_log`, plus n8n pre-LLM ID filename + Aadhaar/PAN regex blocking.

---

## 2. Live Production Infrastructure (No Secrets Stored Here)

| Layer | Live Resource / Location | Key Operational Notes |
| --- | --- | --- |
| **Web Dashboard, Parent PWA & Mini-Vault** | **Vercel Production (`bom1` Mumbai)**: `https://your-saathi-app.vercel.app` (`prj_your_vercel_project_id`) | Next.js 15 Material 3 app (`web/`). Invite-only passwordless Email Link login via Gmail Custom SMTP for **Imran** & **Bilal**, plus zero-login **1-Button Parent PWA (`/parent`)** with revocable SHA-256 family token & T-24h VisitLoop Prep Brief UI. **48/48** Vitest tests, `tsc --noEmit`, `eslint`, and `next build` passing. |
| **Database & Private Storage** | **Supabase Mumbai (`ap-south-1`)**: Project `your-supabase-project-ref` (`https://your-supabase-project-ref.supabase.co`) | Migrations `001_saathi_core.sql`, `002_saathi_storage_and_rls.sql`, `add_vault_doc_type_other`, and `003_parent_access_token.sql` (`add_parent_access_token`) applied. 11 RLS tables (`(select auth.jwt())`), `security_invoker` calendar view, `service_role`-only claim RPC, `pg_cron` daily keep-alive (`03:00 UTC`), private `saathi-vault` bucket, Shaik Family + 5 members seeded (safe placeholders). *(Note: Enable HaveIBeenPwned Leaked Password Protection manually in Auth Dashboard if desired/supported on plan.)* |
| **WhatsApp Backend (n8n Cloud)** | **Project `rvoLCMfHqzYnglV4` / Folder `Saathi` (`YbZ1WU86CkVQWV2D`)** — 7 active workflows | `JS9PXyvg02F3KeyJ` (Inbound WhatsApp + `wamid` dedup + allowlist + opt-out + fanout router), `GEWOH3d0sLxKp9K3` (Multimodal intake + ID block + 108 + Tier-2 Check-In + Scam Shield + Memory + Verifier), `7llH9G75u0a00kDD` (Fanout + quiet hours), `CxT1pphO2kH2yIPw` (0-LLM `APPROVE`/`REJECT`), `wf-saathi-voice` (Parent TTS audio), `u00Wn22G7RJdg2pZ` (Daily 8:30 AM IST), `ev1kESuDjXD8mOc6` (Sunday 4:00 PM IST). Permanent Meta System User token saved in `ErkdGhEWJOCUZZE2`. |
| **n8n Data Tables (Stage 1)** | `saathi_family_members` (`hhLt8frLZXAYWOZw`), `saathi_events` (`tI8pKDuKm5X5IYmH`), `saathi_family_memory` (`cgECtztMLPizuxhG`) | Cleaned to 6 clean memory rows, 6 clean event rows, and all 5 active Shaik Family members (`optedOut`/`pauseUntil` columns added). Two-way n8n ↔ Supabase sync requires adding a Supabase credential in n8n UI later. |

> **Local / Offline n8n Mode:** All 7 workflows are backed up in `n8n/workflows/` and running locally via OrbStack Docker + ngrok — see [LOCAL_N8N_SETUP.md](./LOCAL_N8N_SETUP.md).

---

## 3. Hardened Safety Guardrails & Operational Rules

1. **CRITICAL n8n WhatsApp Publish Rule (`.agent/rules/saathi-whatsapp-n8n.md`):** Never edit/publish `JS9PXyvg02F3KeyJ` in-place while active (causes a ~47 ms trailing `unpublished` hook race that detaches Meta's webhook). Always run sequential `unpublish_workflow` → `publish_workflow` → verify `get_instance_activity` has `published` strictly newest.
2. **Clean Parent Copy & Safety Tiers:**
   - **Urgent (`urgent_108`):** Immediate Dakhini *"call 108"* disclaimer + alert to Zoya, Bilal & Imran — zero debug trace footers or city tags.
   - **Tier-2 Mild Symptoms (`health_checkin`):** Warm Dakhini reply + calm `💛 Health Check-In` alert without false 108 alarms.
   - **ID Privacy:** Zero raw ID numbers in DB; pre-LLM filename + 12-digit Aadhaar / PAN content blocking in n8n; authenticated 15-min single-use claims in Next.js.
   - **Confidentiality:** Never expose `phone_e164` numbers or `.env.local` / service-role / Meta tokens in chat or git. Never run `git commit` or `git push` unprompted.

---

## 4. Links & Artifacts

- **Live Web App (Vercel Mumbai `bom1`):** https://your-saathi-app.vercel.app
- **GitHub Repo (Private — Local Markdown Source of Truth in `docs/`):** https://github.com/shaikrafeek-arch/saathi
- **Week 1 Cohort 11 Submission (Google Doc Tab):** https://docs.google.com/document/d/1OAVt0kbSQTiO_hwKSHWKsL7aL5Dd4_FhtFRzKxOeKHA/edit?tab=t.mvarf4ije2zb
- **Week 2 Cohort 11 Submission (Google Doc Tab):** https://docs.google.com/document/d/1OAVt0kbSQTiO_hwKSHWKsL7aL5Dd4_FhtFRzKxOeKHA/edit?tab=t.zb25e4bi2wll
- **Week 1 Cohort 11 Submission (Standalone Word `.docx` in Drive):** https://docs.google.com/document/d/1T4jl3J5vy-tnz600kwk-BERCHyxgK3EN/edit?usp=drivesdk&ouid=114090574669431126486&rtpof=true&sd=true
- **PRD v0.3 Full Executive Spec & 6-Week Roadmap (Tab 2):** https://docs.google.com/document/d/1OAVt0kbSQTiO_hwKSHWKsL7aL5Dd4_FhtFRzKxOeKHA/edit?tab=t.rpgj8oz0atm5
- **Companion Reference Docs (Read-Only):**
  - CUJ Lifecycle Spec (56 CUJs + Invariants): https://docs.google.com/document/d/1Ju-7L6uJwT0rBm4zHbVljvC_HMYWWeqXvX1V9MCbmHQ/edit
  - One-Page Product Plan: https://docs.google.com/document/d/1b-DJ6ft6nwekGdVTrGiyPVY-WYtVcpSBcgOBYXwyeIs/edit
  - PRD Self-Evaluation Checklist (Weeks 1–5): https://docs.google.com/document/d/1YUXkZEECaWoOIx7nl6L_sRmZUm38cn6n/edit
  - Cohort 11 PRD Template (Weeks 1–5): https://docs.google.com/document/d/1dx2B_2EEhDu3U4VeLKFXNIVncXfKbU4W/edit

---

## 5. Remaining External & Infrastructure Next Steps

1. **Paid Zero-Retention Gemini Billing:** Switch Google AI Studio / Gemini key to Paid Zero-Retention tier (`~₹60/mo`) before sending real family clinic slips or medical audio.
2. **Dedicated `+91` SIM Production WABA Migration:** Connect a dedicated `+91` SIM WABA number in Meta Business Manager (removing sandbox recipient limits) and verify playable Dakhini audio replies (`wf-saathi-voice`) on **Ammi & Baba**'s phones.
3. **Optional Two-Way Sync & QStash Migration:** Add a Supabase credential in n8n UI for automatic two-way WhatsApp ↔ Dashboard sync, and later port n8n webhooks/crons into Next.js API + Upstash QStash/Inngest (`Flash TTS OGG/OPUS`).
