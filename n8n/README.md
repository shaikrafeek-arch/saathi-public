# Saathi Stage-1 `n8n` Visual Backend (Alpha Hybrid)

This folder powers **Stage 1** of Saathi's Two-Stage Build (`n8n` visual orchestration for WhatsApp intake + scheduled `[Suno]` / Chai-Time triggers, paired with our Next.js Caregiver Dashboard, VisitLoop, Surprise Mode, Web/PWA fallback, and deterministic FR7 Mini-Vault API).

Both Stage 1 (`n8n`) and Stage 2 (`100% Next.js + Upstash QStash/Inngest`) share the **exact same Supabase Mumbai schema** (`supabase/migrations/001_saathi_core.sql`) — so moving to Stage 2 requires zero database migration and zero frontend changes.

---

## 1. Quickstart (₹0/Month Local Setup)

1. **Apply the Supabase Mumbai schema:**
   - Create a free Supabase project in **Mumbai (`ap-south-1`)**.
   - Run `supabase/migrations/001_saathi_core.sql` in the Supabase SQL Editor.
   - Create a private Storage bucket named `saathi-vault` (`public = false`).
   - Run `supabase/seed_ring1_example.sql` after replacing the placeholder `+91000000000X` numbers with your Ring-1 numbers.

2. **Start local `n8n` + Cloudflare Tunnel:**
   ```bash
   npx n8n
   # In a second terminal:
   cloudflared tunnel --url http://localhost:5678
   ```
   Copy the generated `https://*.trycloudflare.com` URL.

3. **Set `n8n` Environment Variables:**
   - `GEMINI_API_KEY` — Google AI Studio key (Free tier for synthetic evals; Pay-as-you-go before real PHI)
   - `SUPABASE_URL` — Your Mumbai Supabase project URL
   - `SUPABASE_SERVICE_ROLE_KEY` — Service role key (never commit!)
   - `SAATHI_FAMILY_ID` — UUID returned by `families` insert in `seed_ring1_example.sql`
   - `META_WHATSAPP_TOKEN` — **Permanent System User Token** from Meta Business Suite
   - `META_PHONE_NUMBER_ID` — Meta Free Test Number ID (5 Ring-1 numbers whitelisted)
   - `META_VERIFY_TOKEN` — Any random secret string you enter in Meta Webhook setup
   - `META_TEMPLATE_CHAI_TIME` — Approved Meta Utility template name (e.g. `saathi_chai_time_suno`)
   - `NEXTJS_APP_URL` — Local/Vercel Next.js URL (for deterministic FR5 VisitLoop & FR7 Mini-Vault routing)
   - `SAATHI_INTERNAL_SECRET` — Shared secret header between `n8n` and Next.js API routes

4. **Import Workflows:**
   - In the `n8n` UI (`http://localhost:5678`), import:
     - `n8n/workflows/01_whatsapp_intake_gemini_supabase.json`
     - `n8n/workflows/02_proactive_suno_and_chai_time.json`
   - Set Meta WhatsApp Callback URL to `https://<your-tunnel>.trycloudflare.com/webhook/saathi-whatsapp`.

---

## 2. Meta Free Test Line & Utility Templates Checklist (Gate 2)

- Whitelist all 5 Ring-1 numbers: Amma, Abba, Zoya (Demo City), Rafeek (Tokyo), and Bilal (`chote`, Bangalore).
- Generate a **Permanent System User Token** (do not use the 24h temporary token).
- Submit 2 **Utility** templates (never Marketing):
  1. **Proactive Reminder (`saathi_reminder_suno`):** Short transactional reminder with two quick-reply buttons: `[🔊 Suno / Listen]` and `[Haan, yaad hai]`.
  2. **Sunday Chai-Time (`saathi_chai_time_suno`):** Weekly check-in card with `[🔊 Suno / Listen]` and `[Sab theek hai]`.

---

## 3. Stage 1 → Stage 2 Cutover (Weeks 7+)

When ready to run 24/7 with zero local machine dependency:
1. Deploy the Next.js `/api/webhooks/whatsapp` and QStash/Inngest cron routes to Vercel Hobby.
2. Swap **only** the Meta Webhook Callback URL from `n8n` → `https://<your-app>.vercel.app/api/webhooks/whatsapp`.
3. Deactivate the local `n8n` schedules (`job_id` deduplication in `sent_log` prevents duplicate sends during transition).
