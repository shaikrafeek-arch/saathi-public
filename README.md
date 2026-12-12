# Saathi — Voice-First WhatsApp Family Care Assistant

> **Cohort 11 AI PM Course Capstone & Personal Family Edition**  
> Built for Amma, Abba, and Zoya (Demo City, IST) + Rafeek (Tokyo, JST) on a **₹0/month stack**.

## Locked Scope (v0.3 — FR1–FR7)

- **FR1 — Zero-Friction Voice & Photo Intake:** Dakhini–Telugu–English WhatsApp voice notes, multi-ceremony wedding cards, clinic slips (shared-phone safe).
- **FR2 — Family Memory, Cultural Calendar & 1-Tap Assisted Booking:** Nicknames, doctors, IST + Hijri + Telugu calendar, `date_certainty` (`booked_slot` vs. `needs_booking` → T-14d 1-Tap Call/WhatsApp Clinic prompt).
- **FR3 — Two-Stage Audio-Grounded Verifier & Gemini TTS:** Stage 1 deterministic date/overlap check + Stage 2 fresh pass on encrypted raw audio (15–60 min TTL, then purged) + Gemini Flash TTS (`mono OGG/OPUS`).
- **FR4 — Proactive Reminders & Sunday Chai-Time Check-In:** Meta Utility Templates with 1-Tap `[🔊 Suno]` bridge (opens 24h window at ₹0) + `played` webhook + `pause today` / `keep private`.
- **FR5 — Zoya Care Circle & Doctor Visit Prep Card (Stretch):** Co-equal local helper nudges + day-of call/gratitude nudges + verified weekly digest.
- **FR6 — Elder Scam Shield:** Sandboxed zero-tool classifier (prompt-injection safe) + hardcoded Dakhini audio warning + caregiver alert.
- **FR7 — Safe V1 Family Document Mini-Vault:** 6–8 manually uploaded masked PDFs in a locked Supabase Storage bucket (Mumbai) — **never GitHub, never Gemini** — mandatory 1-tap Rafeek/Zoya approval (15-min single-use token, first-tap-wins) + `audit_log` + 6-month expiry alerts.

## Architecture & ₹0/Month Stack

![Saathi v0.3 Visual User Flow](./docs/saathi_week1_user_flow.png)

| Layer | Tool | Cost |
| --- | --- | --- |
| Messaging | Meta WhatsApp Cloud API (Free Test # + Permanent System User Token) | ₹0 |
| Prototype → App | Week 2: `n8n` webhook → Week 3+: Next.js + Node.js on Vercel Hobby | ₹0 |
| Queue & Cron | Upstash QStash or Inngest (Free Tier) | ₹0 |
| DB & Private Vault | Supabase Free (Mumbai region, RLS + locked private bucket) | ₹0 |
| AI (Audio, Vision, TTS) | Google Gemini API Free Tier (Pay-as-you-go ~₹60/mo before real clinic slips) | ₹0 |

## Cloud + Local Sync Workflow

- **☁️ Cloud Project (`Saathi`):** Google Docs / PRD updates, research, and standalone background tasks.
- **📁 Local Project (`saathi`):** Building & testing the Week-2 Dakhini eval harness, local `n8n` + Cloudflare Tunnel, Next.js app, and webhooks.
- Stay in sync with `git pull` / `git push` on `main`.

> **Privacy Rule:** `eval/recordings/` and `*.pdf` / audio files are strictly gitignored. Never commit real family voice notes, clinic slips, or ID PDFs to GitHub.

## Project Docs

- [Week 1 Submission (Template v0.3)](https://docs.google.com/document/d/1OAVt0kbSQTiO_hwKSHWKsL7aL5Dd4_FhtFRzKxOeKHA/edit?tab=t.mvarf4ije2zb)
- [PRD v0.3 (Full Spec & 6-Week Roadmap)](https://docs.google.com/document/d/1OAVt0kbSQTiO_hwKSHWKsL7aL5Dd4_FhtFRzKxOeKHA/edit?tab=t.rpgj8oz0atm5)
- [Week 1 Word Export (.docx)](https://docs.google.com/document/d/1T4jl3J5vy-tnz600kwk-BERCHyxgK3EN/edit?usp=drivesdk&ouid=114090574669431126486&rtpof=true&sd=true)
