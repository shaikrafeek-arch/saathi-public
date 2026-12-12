# Saathi PRD

*Family care coordination keeping aging parents and distant children in sync.*

| Owner | Status | Version | Scope |
| --- | --- | --- | --- |
| Imran | Live (Phases 1 and 2; Phase 3 In Progress) | v1.4 | Executive Brief: Shaik Family Pilot (₹0/mo Hosting, ~₹60/mo Paid AI) and Paid Family Plan |

---

## 1. Executive Summary

Adult children living far from aging parents (Imran and Bilal living away while Ammi and Baba live in a Tier-2 Indian town) often lose track of everyday family logistics: a 3-month cardiology follow-up 55 km away, multi-ceremony Telugu or Urdu wedding cards, urgent clinic requests for Masked Aadhaar or PAN copies, and WhatsApp KYC scams. Important details stay scattered across paper slips and chats while the local sibling (Zoya) quietly handles physical coordination.

> **Core Job to Be Done:** When something comes up for Ammi and Baba (a doctor follow-up, a family event, a needed ID copy, or a suspicious forward), handle it through their Dakhini voice note or photo with safe caregiver approval, and keep both distant and local siblings informed so nothing slips and everyone knows when to call.

- **Goals:** Deliver a WhatsApp-first companion (deliberately skipping Telegram due to elder scam exposure) paired with an invite-only Caregiver Web Dashboard for Imran and Bilal (keeping Zoya WhatsApp-only with zero dashboard overhead) plus a one-tap Parent Web App (`/parent`) for the **Shaik Family** on ₹0/mo hosting (~₹60/mo paid AI), validating a commercial paid family care plan ($12 to $15/mo vs. ₹1,999+/mo agencies) led by VisitLoop, wedding cards, family Q&A, Sunday Chai-Time, Elder Scam Shield, and Mini-Vault retention hooks.
- **Non-Goals:** Medical diagnosis, medication dosing advice, replacing emergency 108 services, storing bank details/OTPs/passwords, auto-sharing IDs or medical summaries without human approval, or building live payment billing during Alpha.

---

## 2. Core Care Loop and VisitLoop

Saathi sits behind a shared messaging and web layer: WhatsApp handles daily voice-first parent habits, the invite-only Next.js Caregiver Dashboard manages schedules and documents, and `/parent` gives aging parents a simple one-tap Web App fallback.

**Figure 1: Saathi Voice-First Care Loop and VisitLoop Flow**

> **Hero Workflow (VisitLoop v2):** Closes the 4-stage doctor visit gap: T-24h Prep Brief (now live in daily reminders, the Dashboard, and `/parent`) -> Visit-to-Visit Comparison (compares Visit #2 slip/audio vs. Visit #1 verbatim and flags verbal '3 months' follow-ups as needing booking) -> Dual-Audience Plain-Language Gate (10-second plain-English Caregiver Action Card with exact clinical terms in parentheses; routine reports `>=0.90` auto-save with quiet caregiver FYI + immediate calm Dakhini parent recap, while abnormal/suspected findings or `<0.90` hold for `APPROVE #ID`/`REJECT #ID`) -> Calm Dakhini Recap and T-14d booking prompt.

---

## 3. MVP Capabilities and Safety Rules

Safety boundaries are enforced in application code and pre-AI filters, never through prompts alone.

| ID | Feature | Description and Safety Rules |
| --- | --- | --- |
| FR1 | Voice and Photo Intake | Native multimodal AI processes 6-way mirrored languages/scripts (English, Hindi Devanagari, Hinglish, Dakhini, Telugu, Tenglish), wedding cards, PDFs, and clinic slips. Enforces allowlist, atomic message deduplication, and clinic nickname mapping (Ammi/Baba). |
| FR2 | Memory, Calendar, and Q&A | Smart Front-Door Router separates greetings, grounded non-medical Q&A (zero medical PHI sent to search), and family care/health. Maintains 24h 5-turn PHI-redacted context, checks +/-3 day overlaps, supports chat schedule edits (cancel, complete, reschedule), and handles directed reminders. |
| FR3 | Two-Step Verification and Dual-Audience Cards | Application code validates calendar math first. Stage-2 verifier audits medical items, `<0.90` confidence, or unclear dates with untrusted-input prompt isolation and fail-closed abnormal overrides. Sends plain-English Caregiver Action Cards and warm Dakhini parent assurance recaps. |
| FR4 | Scheduled Reminders and Digest | Three approved Meta Utility templates (`saathi_caregiver_alert`, `saathi_daily_reminder`, `saathi_sunday_digest`) bridge the 24-hour window for daily 8:30 AM IST reminders, T-24h visit prep briefs, and Sunday 4:00 PM IST digests. Enforces `stop`/`pause`/`resume` and quiet hours (9 PM to 7 AM IST, bypassed only for urgent 108). |
| FR5 | VisitLoop v2, Check-Ins, and /parent | Runs the 4-stage doctor visit cycle with smart normal-vs-abnormal holds (never leaking unapproved clinical notes to parents), calm caregiver health check-ins, caregiver-only Surprise Mode, and an elder-ready `/parent` Web App (`HttpOnly` cookie session, offline snapshot, `A/A+` large text, 12h IST times, tappable `tel:108`, revocable link). |
| FR6 | Elder Scam Shield | Isolated classifier inspects forwarded KYC, bank, lottery, and digital-arrest scams across English, Dakhini, and Telugu phrases. Blocks prompt injection, returns a plain Dakhini warning, and alerts caregivers. |
| FR7 | Document Mini-Vault | Locked private storage supporting seven document types (Masked Aadhaar, PAN, Passport, Insurance/OP Card, Voter ID, Driving Licence, Other) with magic-byte upload checks, keyboard-accessible dropzone, DB-before-Storage delete, 15-minute single-use approval tokens, 5-minute signed links, and zero AI file access. |
| NFR | Safety, Privacy, and Reliability | Live zero-retention paid Gemini AI tier, pre-AI Unicode ID/OTP blocker, Devanagari/Telugu 108 safety idioms with parallel caregiver dispatch, live shared Dashboard-to-WhatsApp Kill Switch + atomic WAMID gate, strict web security headers, tightened RLS, PII-redacted Error/DLQ handler, and 76/76 passing unit, concurrency, and security tests. |

---

## 4. Alpha Technology Stack (₹0/mo Hosting, ~₹60/mo Paid AI)

The alpha pairs ₹0/mo managed hosting with a live paid zero-retention Gemini AI tier (~₹60/mo) for real family health records.

| Layer | Tool | Cost | Notes |
| --- | --- | --- | --- |
| Messaging | Meta WhatsApp Cloud API | ₹0/mo | WhatsApp-first experience for parents and local care; all three Utility templates approved and active. Dedicated +91 SIM migration queued next for parents. |
| Workflows and Web App | Two-Mode Workflows (Local Docker) + Next.js on Vercel + `/parent` PWA | ₹0/mo | Self-hosted Docker workflows power live WhatsApp intake and schedules today (24/7 Vercel cloud consolidation queued next); Vercel hosts the Caregiver Dashboard (Imran and Bilal), Mini-Vault, and elder `/parent` PWA. |
| Database and Storage | Supabase PostgreSQL and Private Storage | ₹0/mo | Stores schedules, visit notes, revocable parent tokens, shared WhatsApp Kill Switch/atomic WAMID gate RPCs, immutable audit logs, and private Vault files with strict RLS. |
| AI and Voice Audio | Gemini Multimodal AI (Paid Zero-Retention Tier) | ~₹60/mo | Live paid zero-retention Gemini tier processes voice notes, photos, PDFs, grounded search Q&A, Stage-2 verification, and VisitLoop v2 cards (OpenAI TTS disabled locally; Gemini TTS planned). |

> **Companion Docs:** See [Week 1 PRD](submissions/week1_prd.md) and [Week 2 PRD](submissions/week2_prd.md).
