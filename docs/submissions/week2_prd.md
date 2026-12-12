# Saathi PRD: Prioritization and Roadmap

*Family care coordination keeping aging parents and distant children in sync.*

| Owner | Status | Version | Scope |
| --- | --- | --- | --- |
| Imran | Live (Phases 1 and 2; Phase 3 In Progress) | v1.4 | Sections 3 and 4: Risk Map, Prioritization, and Roadmap |

---

## Section 3: Prioritization and Component Risk Assessment

### 3.1 Agentic Workflow Component Breakdown (C1 to C8)

Saathi decomposes into eight discrete components across WhatsApp workflows and the Web App, separating probabilistic AI understanding from rule-based safety gates.

**Figure 1: Saathi Component Breakdown and Risk Map (C1 to C8)**

| Component | Type | Core Responsibility | Mapped FR / Status |
| --- | --- | --- | --- |
| C1: Intake and Guardrails | Rule-Based Code | Family allowlist, shared Kill Switch + atomic WAMID gate, pre-AI Unicode ID/OTP blocker, Smart Front-Door Router, and opt-out/pause/resume controls. | FR1, NFR: Live |
| C2: Voice and Document Extraction | AI Pipeline | Native multimodal understanding with 6-way language/script mirroring across voice notes, wedding cards, clinic slips, and PDFs into structured fields. | FR1: Live |
| C3: Family Memory, Calendar, and Q&A | Hybrid (Code + DB) | Stores clinic nicknames, doctors, and 24h 5-turn redacted context; handles chat schedule edits (`cancel`, `complete`, `reschedule`), grounded non-medical Q&A, +/-3 day overlaps, and Surprise Mode. | FR2, FR5: Live |
| C4: Two-Step Date and Safety Verifier | Hybrid (Code + AI) | Validates dates in code first, audits medical/uncertain (`<0.90`) items with untrusted-input prompt isolation and fail-closed abnormal overrides, and enforces atomic `APPROVE #ID`. | FR3: Live |
| C5: Reminders and Proactive Bridge | Hybrid (Code + Templates) | Delivers daily 8:30 AM IST reminders (with T-24h prep brief), Sunday digests, parallel Urgent 108 dispatch, quiet hours, and 3 approved Meta Utility templates (Gemini TTS planned). | FR3, FR4: Live |
| C6: Elder Scam Shield | Isolated AI + Code | Detects KYC/bank/lottery/digital-arrest forwards across English, Dakhini, and Telugu; returns plain Dakhini warning and alerts caregivers. | FR6: Live |
| C7: Document Mini-Vault | Rule-Based Code | Private storage for 7 doc types with magic-byte checks, keyboard dropzone, DB-before-Storage delete, zero AI file access, 15-minute approval links, and masked audit logs. | FR7: Live |
| C8: VisitLoop v2, Check-Ins, and /parent | Hybrid (Code + AI) | Dual-audience plain-English/Dakhini cards, smart normal-vs-abnormal holds, calm check-ins, Devanagari/Telugu 108 idioms, and elder `/parent` PWA (`HttpOnly` cookie, offline cache, `A/A+`, `tel:108`). | FR5, NFR: Live |

### 3.2 Component Risk Assessment

This table summarizes failure risk, feedback speed, and operational guardrails across all eight components (C1 to C8).

| Component | Data and Feedback Speed | Key Risk Mitigation | Risk |
| --- | --- | --- | --- |
| C1: Intake and Guardrails | Rule-based gates; instant webhook and DLQ logs. | Atomic WAMID gate, live Kill Switch RPC (fail-open for 108 safety), pre-AI Unicode ID/OTP blocking, and Error/DLQ handler. | Low |
| C2: Voice and Extraction | Multimodal AI on real speech and slips; instant mirrored reply. | Paid zero-retention Gemini live; 6-way language/script mirroring; clinic glossary; confidence `<0.90` hold rule; two-step verification. | Med-High |
| C3: Memory and Q&A | Hybrid DB lookups; chat and dashboard edits. | Tightened RLS + fail-closed caregiver auth, PHI-redacted 24h chat turns, medical pre-guard on search Q&A, +/-3 day overlap checks. | Low |
| C4: Two-Step Verifier | Code check plus fresh AI audit on medical or `<0.90` items. | Untrusted-input prompt isolation, fail-closed Stage-2 abnormal override, atomic caregiver `APPROVE #ID` lock, non-diagnosis boundary. | Medium |
| C5: Reminders and Proactive Bridge | Scheduled Meta templates plus parallel alert dispatch. | Quiet hours + Kill Switch check in code; parallel 108 delivery; 3 Meta Utility templates live; Gemini TTS + dedicated +91 next. | Medium |
| C6: Scam Shield | Isolated classifier with instant caregiver alert. | Prompt-injection isolation, expanded Dakhini/Telugu scam idioms, zero URL fetching, plain Dakhini warning copy. | Medium |
| C7: Doc Mini-Vault | Rule-based auth and token gate; 76/76 automated tests. | Zero AI access, magic-byte validation, DB-before-Storage delete (immutable audit fix), CSP/HSTS headers, masked audit log, 15-minute links. | Low |
| C8: VisitLoop v2 and /parent | Dual-audience cards, holds, and offline-ready `/parent` PWA. | Calm check-in tier avoids 108 false alarms; unapproved clinical notes never leak to parents; `/parent` `HttpOnly` cookie, offline cache, `A/A+`, `tel:108`. | Low-Med |

#### Core AI Evaluation (C2: Dakhini Voice and Card/Slip Extraction)

| Check | Purpose | Result |
| --- | --- | --- |
| Is AI necessary? | Confirm simple rules cannot solve the problem. | Pass (AI Essential): Rule-based logic has no family memory and fails on mixed Dakhini-Telugu-English speech, handwriting, and wedding cards. |
| Is training/eval data ready? | Verify inputs exist for testing. | Pass (Zero/Few-Shot + Family Data): Multimodal models work zero-shot; family voice notes, cards, and benchmarks validate recall. |
| Can one AI pipeline handle it? | Confirm media parsing and routing work end to end. | Pass (Live): Audio, images, and PDFs route directly without lossy intermediate speech-to-text. |
| Can it meet accuracy targets? | Set quality thresholds for family trust. | Med-High Risk: Target >=75% first-pass accuracy, guarded by confidence bands, +/-3 day overlap alerts, and verification. |
| Can unit economics scale? | Check monthly cost beyond one family. | Pass: ₹0/mo hosting on two-mode alpha stack; ~₹60/mo per family on live paid AI tier, fitting cleanly inside a $12 to $15/mo paid family plan. |
| How fast is feedback? | Ensure mistakes are caught rapidly. | Instant (Seconds to Same-Day): Immediate Dakhini read-back in chat plus direct caregiver edits in the Web Dashboard. |
| What privacy laws apply? | Protect personal health data (PHI). | DPDP & PHI Strict: Paid zero-retention AI tier is live on real clinic slips; unapproved holds hidden from parents; Vault isolated from AI. |
| What bias risks exist? | Guard against elderly dialect misrecognition. | High Bias Risk: Mitigated with per-family glossaries (chote = Bilal) and polite 'meri galti' self-correcting phrasing. |
| How transparent is output? | Ensure families can verify every action. | High: Plain Dakhini summaries, caregiver visit-to-visit previews, and an append-only audit log. |
| How easy is evaluation? | Confirm automated objective testing. | Easy: 5-user concurrency stress suite plus 76/76 passing Vitest unit, security, and workflow invariant tests. |

### 3.3 Feature Prioritization and MVP Scope Rationale

| Feature or Capability | Value | Risk | Cost/Mo | Priority and Decision |
| --- | --- | --- | --- | --- |
| FR1 + FR2: Voice Intake, Memory, Search, and Chat Edits | Very High | Med-High | ₹0/mo | P0 (Live): 6-language mirroring, Smart Front-Door Router, 24h context, and chat schedule edits. |
| FR3: Two-Step Verifier, VisitLoop v2, and Holds | Very High | Medium | ~₹60/mo | P0 (Live): Paid zero-retention AI, `<0.90` & abnormal hold gate, plain-English/Dakhini dual cards. |
| FR4: Scheduled Reminders, Digest, and 3 Templates | Very High | Medium | ₹0/mo | P0 (Live): 8:30 AM & Sunday digests, 3 Meta templates, Kill Switch & `resume` support. |
| NFR: 108 Safety Net, ID/OTP Block, Audit Hardening | Critical | Low-Med | ₹0/mo | P0 (Live): Atomic WAMID gate, pre-AI Unicode ID/OTP blocker, CSP/RLS, DLQ handler, 76/76 tests. |
| FR5: Caregiver Dashboard, Surprise Mode, /parent PWA | Very High | Low | ₹0/mo | P1 (Live): Elder `A/A+` UI, iOS `HttpOnly` cookie + offline snapshot, concurrent-verify conflict guard, `tel:108`. |
| FR6 + FR7: Scam Shield and Document Mini-Vault | High | Low | ₹0/mo | P1 (Live): Scam protection + 7 Vault types with magic-byte checks and safe DB-first delete. |
| Clinic Calling, Drive Sync, and Billing | Low-Med | High | ₹500+ | Deferred (V2): Replaced by 14-day caregiver booking nudges. |
| Telegram, Bank Info, OTPs, Med Dosing | Negative | Extreme | N/A | Excluded: Hard-blocked in code for elder safety. |

- **1. VisitLoop Core plus Weekly Habits:** Reuses core voice/card pipelines for daily coordination while making VisitLoop doctor continuity the clear anchor for a $12 to $15/mo paid family plan.
- **2. Safety Gates First:** Verifies Dakhini accuracy, proactive template compliance, and isolated Vault approvals before scaling past the Shaik Family pilot.
- **3. Zero Lock-In and Hard Harm Boundaries:** Pairs WhatsApp with `/parent` PWA fallback so parents are never locked out, while code permanently blocks medical dosing, OTPs, bank details, and unapproved Vault sends.

---

## Section 4: Phased Roadmap

| Phase | Status | Core Deliverables | Next Trigger or Gate |
| --- | --- | --- | --- |
| Phase 1: Core WhatsApp Brain and Paid AI | Done (Live) | Live paid zero-retention Gemini tier, 6-language mirroring, Smart Front-Door Router, 24h redacted chat context, chat schedule edits, VisitLoop v2 dual-audience cards with normal-vs-abnormal holds, multilingual 108 dispatch, Scam Shield, and pre-AI Unicode ID/OTP blocking. | Verified live on bilingual clinic slips and VisitLoop v2 family tests. |
| Phase 2: Dashboard, Vault, Elder /parent PWA, and Audit Hardening | Done (Live) | Caregiver Dashboard (concurrent-verify conflict guard, Surprise Mode, Revoke Link), Mini-Vault (safe DB-first delete, tightened RLS, magic-byte validation), elder `/parent` PWA (`HttpOnly` cookie, offline snapshot, `A/A+`, `tel:108`), live WhatsApp Kill Switch + atomic WAMID gate, Error/DLQ handler, and 76/76 passing tests. | Audited across security, concurrency stress (5-user burst), UX, and live health checks. |
| Phase 3: 24/7 Cloud Consolidation and Dedicated Parent Line | In Progress | All 3 Meta Utility templates approved and active. Next sprint: consolidate WhatsApp webhook, multimodal brain, and `@vercel/schedules` daily/Sunday jobs into Next.js + Supabase on Vercel for 24/7 uptime with real-time 2-way Dashboard sync, plus dedicated +91 parent line and Gemini TTS. | Eliminates local Docker/laptop dependency ahead of full always-on family use. |
| Phase 4: Commercial Family Plan and Multi-Household Scale | Upcoming | Expand beyond the Shaik Family pilot into a $12 to $15/mo paid family care plan with multi-family onboarding, billing, and retention analytics. | Gate: >=65% weekly engagement and strict 0 safety/Vault violations. |
