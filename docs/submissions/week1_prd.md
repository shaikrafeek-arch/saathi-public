# Saathi PRD: Problem and Solution

*Family care coordination keeping aging parents and distant children in sync.*

| Owner | Status | Version | Scope |
| --- | --- | --- | --- |
| Imran | Live (Phases 1 and 2; Phase 3 In Progress) | v1.4 | Sections 1 and 2: Problem, Personas, Metrics, and Solution |

---

## Section 1: Problem Definition

### 1.1 Problem and Job to Be Done

Adult children living far from aging parents (Imran and Bilal living away while Ammi and Baba live in a Tier-2 Indian town) lose visibility into everyday family logistics: a 3-month cardiology follow-up requiring a 55 km clinic trip, multi-ceremony Telugu or Urdu wedding cards, urgent clinic requests for Masked Aadhaar or PAN copies, and WhatsApp KYC scams. Because everything sits across verbal conversations, paper slips, and busy chats, follow-through slips while the local sibling (Zoya) quietly absorbs physical coordination.

> **Core Job to Be Done:** When something is coming up for Ammi and Baba (a doctor follow-up, a family event, a needed ID copy, or a suspicious forward), handle it through their Dakhini voice note or forwarded photo with safe human approval, and keep both distant and local siblings informed so nothing slips and everyone knows when to call.

### 1.2 Target Personas and Market Scope

Validated first on the **Shaik Family** on ₹0/mo hosting (~₹60/mo paid AI), targeting a commercial family care plan ($12 to $15/mo) across households living in different cities or countries.

| Persona | Role and Context | Core Pain Points | Primary Needs |
| --- | --- | --- | --- |
| Primary Coordinator and Buyer (Imran and Bilal) | Adult children (ages 28 to 45) living in another city or abroad. Manage both WhatsApp alerts and the Caregiver Web Dashboard. | Hear about doctor follow-ups or events late. Worry without calling daily. Act as single bottleneck for ID copies. | Verified doctor visit summaries, +/-3 day conflict alerts, 14-day booking prompts, and one-tap ID share approvals. |
| Primary End Users (Ammi and Baba) | Aging parents (ages 60 to 75) in a Tier-2 Indian town speaking Dakhini, Telugu, and English. Comfortable with WhatsApp voice notes, not Telegram or typing. | Forget verbal 3-month doctor follow-ups. Misplace clinic slips and IDs. Targeted by WhatsApp KYC/lottery scams. | Speak naturally in Dakhini on WhatsApp, receive warm Dakhini replies (playable audio planned via Gemini TTS) with stop/pause/resume control in WhatsApp, or tap /parent for one-tap read-aloud. |
| Local Caregiver (Zoya) | Sibling living near parents in IST. Handles physical clinic trips and errands via WhatsApp with zero dashboard overhead. | Absorbs local coordination work silently. Lacks shared schedule visibility across time zones. | Shared upcoming family schedule, calm health check-ins, priority emergency alerts, and quick WhatsApp approvals. |

### 1.3 Why Worth Solving, Alternatives, and Competitive Advantage

- **Migrant-parent demographic gap:** India's LASI survey (2017-18, n = 19,401 adults aged 60+) shows 36% of older parents have at least one migrant child and 35% live as empty nesters [1], with higher chronic disease prevalence (hypertension, diabetes, heart disease) among parents of migrant sons [2].
- **Ageing and migration scale:** India's 60+ population is projected to reach ~21% (301M) by 2050 [3], alongside ~34.4M Indians living abroad as of 2025 [4] and millions in other Indian cities.
- **Follow-through breakdown:** Chronic medication non-adherence affects 60 to 75% of elderly patients [5], rural Indian geriatric studies report 41.2% low adherence [6], and parent-child communication gaps compound missed care [7].
- **Real-world family validation:** In the Shaik Family, cardiology follow-ups require a 55 km town-to-clinic trip, wedding invitations arrive in Telugu or Urdu, and ID copies are frequently requested over WhatsApp.

| Alternative | What It Misses for Families |
| --- | --- |
| General AI Chatbots (ChatGPT, Claude, Meta AI) | Starts cold every chat, expects parents to type in English, offers no proactive WhatsApp reminders, no sibling doctor-visit loop, and no human-approved document vault. |
| Desktop AI Productivity Assistants | Designed for office workers at a computer rather than aging parents using WhatsApp voice notes on mobile phones. |
| Family WhatsApp Groups and Calls | Important dates and verbal 'come back in 3 months' clinic instructions get buried in daily scrollback. |
| Google Calendar and DigiLocker | Single-user apps requiring manual typing and OTP logins. Parents cannot forward a Telugu wedding card or ask by voice for a Masked Aadhaar copy. |
| Full-Service Eldercare Agencies | Human-staffed home care (₹1,999+/mo) built for frail metro seniors rather than independent parents needing lightweight continuity. |

- **Dakhini voice comprehension:** Commercial speech-to-text drops Dakhini dialect; Saathi processes mixed Dakhini-Telugu-English speech directly with per-family memory.
- **VisitLoop continuity:** Connects T-24h visit prep, visit-to-visit slip comparison, caregiver approval, and plain Dakhini recaps (with Gemini TTS audio planned) across siblings.
- **WhatsApp-first plus /parent PWA:** Runs inside WhatsApp (avoiding Telegram due to scam exposure) with 3 approved Meta Utility templates and a zero-login `/parent` Web App.
- **Code-enforced sibling trust:** Coordinates all three siblings with zero AI access to Vault ID files, authenticated approvals, and revocable parent web links.

### 1.4 Why Agentic AI Over Rule-Based Systems

- **Unstructured multilingual inputs:** Parents send noisy Dakhini-Telugu-English voice notes ('chote next Thursday aa raha', '3 mahine baad aana'), photographed multi-ceremony Telugu/Urdu wedding cards, handwritten clinic slips, and evolving WhatsApp scams.
- **Why rule-based systems fail:** Static rules and regex have no family memory or conversational context; they cannot resolve nicknames (chote = Bilal), distinguish a casual remark from a booked clinic slot, check +/-3 day family travel clashes, or compare two clinic slips.
- **Hybrid safety boundary:** AI handles unstructured speech/image extraction and VisitLoop summaries, while application code owns all safety gates: allowlist, deduplication, urgent 108 notices, calm health check-ins, pre-AI ID blocking, scam isolation, Surprise Mode isolation, and Vault approvals.

### 1.5 Core Metrics

| Metric Type | Definition and Measurement | Target |
| --- | --- | --- |
| North Star | Weekly Unprompted Parent Engagement: share of weeks parents reply to Sunday Chai-Time, forward cards/scams, or ask Saathi a question unprompted. | >=65% of weeks after onboarding |
| Primary 1 | First-Pass Entity Accuracy: share of voice notes and cards extracted with correct person, event, and date without manual edits. | >=75% initially, rising weekly |
| Primary 2 | On-Time Follow-Through: share of confirmed checkups and family events handled on time (booked vs. unbooked tracked separately). | >=90% across Shaik Family events |
| Secondary 1 | Verifier Catch Rate vs. False Alarms: share of seeded date errors caught by verification without noisy false alerts. | >=90% caught; under 20% false alarms |
| Secondary 2 | Voice/Read-Aloud and Caregiver Action Rate: parent audio/read-aloud engagement plus sibling approvals on visits and reminders. | >=70% engagement; >=60% action rate |
| Guardrail | Safety and Vault Violations: unconfirmed health saves, unverified doctor summaries, medical-advice leaks, or unapproved ID sends. | Strict 0 violations (100% pass) |

---

## Section 2: Solution Definition

### 2.1 End-to-End Flow and Architecture

- **Live Today:** Two-mode alpha architecture: always-on Next.js on Vercel and Supabase Cloud power the Caregiver Dashboard (Imran and Bilal), Document Mini-Vault, elder-ready `/parent` PWA (`HttpOnly` cookie session + offline snapshot), and shared live WhatsApp Kill Switch / atomic WAMID gate; eight active self-hosted Docker workflows handle 6-language WhatsApp intake, Smart Front-Door routing, VisitLoop v2 dual-audience cards, daily 8:30 AM IST reminders (with T-24h prep briefs), Sunday digests, atomic caregiver approvals, and Error/DLQ alerts on a live paid zero-retention Gemini AI tier.
- **Remaining External Rollout:** Consolidate WhatsApp webhook, multimodal brain, and schedules natively into Vercel + Supabase for 24/7 uptime with real-time 2-way Dashboard sync, and connect a dedicated +91 parent line.

**Figure 1: Saathi Voice-First Care Loop and VisitLoop Flow**

> **24-Hour Proactive Utility Bridge:** Meta restricts free-form WhatsApp messages outside a 24-hour user reply window. All three Meta Utility templates (`saathi_caregiver_alert`, `saathi_daily_reminder`, `saathi_sunday_digest`) are approved and live across scheduled reminder and caregiver alert error/fallback paths.

### 2.2 Mitigating AI Risks and Decision Policy

| AI Risk | How Saathi Mitigates It |
| --- | --- |
| Hallucination and Date Mishearing | Code checks calendar math and +/-3 day overlaps first; Stage-2 AI verifier independently audits medical items, `<0.90` confidence, or invalid dates with fail-closed abnormal overrides before formatting readable dates ('2 Feb 2027'). |
| Memory and Context Fragmentation | Shared family memory maps nicknames (chote = Bilal), doctors, and past visits so replies stay grounded and speaker-aware. |
| Dialect Drift Over Time | Caregivers can teach doctors and hospitals in chat or correct events directly in the Caregiver Web Dashboard. |
| Explainability and Auditability | Parents get plain Dakhini confirmations; caregivers see side-by-side visit comparisons and a full append-only activity audit trail. |
| Prompt Injection and Medical Drift | Prompts wrap untrusted input in isolation tags and enforce deterministic medical guards on web-search Q&A. Pre-AI blockers catch Unicode/spaced IDs and live OTPs before AI calls; unapproved clinical holds never reach parents; Vault files remain 100% hidden from AI. |

> **Agent Decision Policy:** Routine medical reports (`>=0.90` confidence + Stage-2 agreement + no abnormal finding) auto-save with quiet caregiver FYI and immediate calm parent recap. Abnormal/suspected findings or `<0.90` confidence hold for explicit caregiver `APPROVE #ID` / `REJECT #ID` (never leaking unapproved clinical notes to parents). Medium general confidence (`0.60` to `0.85`) asks one polite clarifying question; low (`<0.60`) escalates to Zoya, Bilal, and Imran.

### 2.3 Functional Requirements (User Stories)

| ID | Feature | User Story | Acceptance Criteria |
| --- | --- | --- | --- |
| FR1 | Voice and Photo Intake | As an elderly parent, I want to speak or text in Dakhini, Hindi, Telugu, or English or forward wedding cards/clinic slips on WhatsApp without effort. | Processes audio, images, and PDFs natively with 6-way language/script mirroring (English, Hindi Devanagari, Hinglish, Dakhini, Telugu, Tenglish), allowlist, clinic nickname mapping, and atomic deduplication. |
| FR2 | Memory, Calendar, and Q&A | As a distant child, I want Saathi to remember nicknames, doctors, and plans so checkups and family travel never clash. | Resolves nicknames; Smart Front-Door Router separates casual/search Q&A (zero medical PHI) from family care; keeps 24h 5-turn redacted context; supports chat schedule edits (`cancel`, `complete`, `reschedule`) and conflict alerts. |
| FR3 | Verification and Dual-Audience Cards | As a distant child, I want health dates verified independently with crisp caregiver summaries and gentle parent reassurance. | Code checks dates first; Stage-2 AI verifies medical items fail-closed; outputs 10-second plain-English Caregiver Action Cards paired with warm 2-line Dakhini parent assurance recaps. |
| FR4 | Reminders and Chai-Time | As a parent, I want warm scheduled check-ins with simple control to pause, stop, or resume anytime. | Daily 8:30 AM IST reminders (with T-24h VisitLoop Prep Brief), Sunday 4:00 PM IST digest, 3 approved Meta templates active, `stop`/`pause`/`resume` controls, Kill Switch check, and quiet hours. |
| FR5 | VisitLoop v2, Check-Ins, and /parent | As siblings across cities, we want doctor-visit continuity, calm health check-ins, and an easy elder web app. | Smart normal-vs-abnormal holds (never leaking unapproved notes), atomic caregiver `APPROVE #ID`, calm check-in alerts, Surprise Mode isolation, and elder `/parent` PWA (`HttpOnly` cookie, offline snapshot, `A/A+` text, 12h IST times, `tel:108`, revocable link). |
| FR6 | Elder Scam Shield | As a parent, I want forwarded KYC, bank, or lottery scams checked instantly. | Isolated classifier detects English, Dakhini, and Telugu scam idioms, blocks prompt injection, returns plain Dakhini warning, and alerts Zoya, Bilal, and Imran. |
| FR7 | Document Mini-Vault | As a caregiver, I want invite-only access to family IDs with zero AI exposure. | Locked private storage for 7 doc types, magic-byte validation, keyboard dropzone, DB-before-Storage delete, 15-minute single-use approval tokens, 5-minute signed links, and masked audit log. |
| NFR | Safety and Reliability | As a family, we want plain 108 emergency notices, strict privacy, and stress-tested reliability. | Multilingual 108 idioms with parallel caregiver dispatch, live paid zero-retention AI, pre-AI Unicode ID/OTP blocker, shared Dashboard-to-WhatsApp Kill Switch, CSP/HSTS headers, tightened RLS, fail-closed auth, Error/DLQ handler, and 76/76 passing Vitest tests. |

### Sources and Citations

1. [Sarkar and Kasemi, Physical and mental health among older parents (LASI 2017-18), SSM Population Health, 2023](https://doaj.org/article/21e89c2cf6774729b4eda9635689bbf5)
2. [Left-behind older parents of migrant sons, BMC Public Health, 2023 (LASI 2017-18)](https://bmcpublichealth.biomedcentral.com/counter/pdf/10.1186/s12889-023-17012-9.pdf)
3. [Disease pattern and prescription adherence among geriatric patients in North India (PMC)](https://pmc.ncbi.nlm.nih.gov/articles/PMC6967230)
4. [The Week citing MEA reply in the Rajya Sabha, Sep 2025 (34.4M Indians abroad)](https://www.theweek.in/news/middle-east/2025/09/06/how-many-indians-live-in-gulf-arab-countries-new-report-sheds-light-on-migrant-numbers-for-better-policy-making.html)
5. [PORA-MEDAdhere trial protocol, medRxiv, 2025 (60 to 75% chronic non-adherence)](https://www.medrxiv.org/content/10.1101/2025.07.03.25330787.full.pdf)
6. [Morbidity profile and healthcare use among geriatric populations in rural Uttarakhand (PMC)](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC10767467/)
7. [CNN citing IVHSeniorCare survey on parent-child communication gaps](https://amp.cnn.com/cnn/2018/11/02/health/india-elderly-social-life-family-intl)
