# Saathi — Local / Offline n8n Hosting Runbook

> **Status:** LIVE locally on Mac (OrbStack Docker + ngrok Free static domain). No n8n Cloud or ngrok Paid subscription required.

---

## 1. Two-Mode Architecture (Cloud vs. Local / Offline)

Saathi now separates **always-on Cloud services** from **WhatsApp workflow execution**:

| Component | Cloud Mode | Local / Offline Mode | Always-On? |
| --- | --- | --- | --- |
| **Caregiver Dashboard, `/parent` PWA & Mini-Vault** | Vercel Production (`bom1` Mumbai): `https://your-saathi-app.vercel.app` | Same (always hosted on Vercel) | Yes (24/7) |
| **Database & Private Vault Storage** | Supabase Mumbai (`your-supabase-project-ref`) | Same (always hosted on Supabase) | Yes (24/7) |
| **7 WhatsApp n8n Workflows** | n8n Cloud (`your-workspace.app.n8n.cloud`) — **Unpublished** before trial expiry | **OrbStack Docker (`saathi-n8n:5678`) + ngrok (`https://your-saathi-tunnel.ngrok-free.dev`)** — **LIVE** | While Mac is awake & plugged in |

> **Meta Single-Webhook Rule:** Meta allows only **one** live webhook URL per Facebook App. Always **Unpublish** `Receive Saathi WhatsApp message` on the inactive host before **Publishing** it on the active host.

---

## 2. Exact Startup & Restart Commands (Mac)

### A. Start the Public HTTPS Tunnel (Keep Terminal Tab Open)
```bash
ngrok http 5678 --url https://your-saathi-tunnel.ngrok-free.dev
```
Confirm the `Forwarding` line reads:
`https://your-saathi-tunnel.ngrok-free.dev -> http://localhost:5678`

*(Use port `5678`, never `80`.)*

### B. Start / Verify Local n8n Container (OrbStack Docker)
First-time creation (already created on this Mac):
```bash
docker volume create n8n_data

docker run -d --name saathi-n8n \
  --restart unless-stopped \
  -p 5678:5678 \
  -e GENERIC_TIMEZONE="Asia/Kolkata" \
  -e TZ="Asia/Kolkata" \
  -e WEBHOOK_URL="https://your-saathi-tunnel.ngrok-free.dev/" \
  -e N8N_SECURE_COOKIE="false" \
  -v n8n_data:/home/node/.n8n \
  docker.n8n.io/n8nio/n8n:latest
```
Common checks:
- Open local UI: `http://localhost:5678`
- Check container status: `docker ps --filter name=saathi-n8n`
- Inspect live ngrok requests: `http://127.0.0.1:4040`

---

## 3. Backup Inventory & Import Rules

### Exported Workflow JSONs (`n8n/workflows/`)
All 7 live workflows are backed up as sanitized JSON (zero secrets embedded):
1. `Receive Saathi WhatsApp message.json` (`23` nodes)
2. `Process Saathi family message.json` (`48` nodes — all 11 Gemini nodes on `models/gemini-4-hydrogen`)
3. `Notify Saathi family WhatsApp.json` (`10` nodes)
4. `Handle Saathi caregiver approval.json` (`9` nodes)
5. `Send Saathi WhatsApp voice audio.json` (`7` nodes — `Transliterate to Devanagari` updated to `models/gemini-4-hydrogen`; `Generate Dakhini Speech` OpenAI TTS disabled locally so zero OpenAI credits are needed)
6. `Send Saathi daily reminders.json` (`12` nodes — includes T-24h VisitLoop Prep Brief)
7. `Send Saathi Sunday weekly digest.json` (`12` nodes)

### Exported Data Tables (Stored Outside Git for Privacy)
The 3 Data Table CSVs (`saathi_family_members`, `saathi_events`, `saathi_family_memory`) live in a private backup folder **outside** this Git repo so family `phoneNumber` values can never be committed.
- **CSV Import Gotcha:** n8n automatically creates reserved `id`, `createdAt`, and `updatedAt` columns on new Data Tables. Remove those 3 columns from any exported CSV before importing into a fresh n8n instance, and ensure `phoneNumber` stays plain digits (not scientific notation).

---

## 4. Local Credentials, Re-Linking & Publish Order

### Required Local Credentials (`http://localhost:5678` → Credentials)
1. **`Saathi WhatsApp API`** (*WhatsApp API*): Permanent Meta System User Token + WhatsApp Business Account ID.
2. **`Saathi WhatsApp Trigger`** (*WhatsApp OAuth API*): Meta App ID (Client ID) + App Secret (Client Secret) from Meta Developers → App Settings → Basic.
3. **`Saathi Gemini API`** (*Google Gemini(PaLM) API*): Google AI Studio Gemini API key. *(Reassign all AI/JSON Fixer nodes that previously used `Gateway credits` to `Saathi Gemini API`.)*
4. *(Optional)* OpenAI TTS (`Generate Dakhini Speech`) is disabled locally because n8n Gateway Credits only exist on n8n Cloud.

### Re-Linking & Bottom-Up Publish Order (Fresh Import / Migration)
On a fresh import, switch every Data Table node and `Execute Sub-workflow` node from **`By ID` → `From list`** to select the newly created local IDs, then **Save → Publish** strictly bottom-up:
1. `Send Saathi WhatsApp voice audio` *(no sub-workflows)*
2. `Process Saathi family message`
3. `Notify Saathi family WhatsApp`
4. `Handle Saathi caregiver approval`
5. `Send Saathi daily reminders` & `Send Saathi Sunday weekly digest`
6. `Receive Saathi WhatsApp message` **LAST** *(registers the active Meta webhook automatically)*

---

## 5. Daily Operations (Keeping Mac Online While Away)

- **Screen locked with lid open (`Control + Command + Q`):** Keeps working while plugged in.
- **Closing the lid / Sleep mode:** Pauses macOS Wi-Fi, Docker, and ngrok — WhatsApp stops replying until awake.
- **Recommended Mac settings:**
  1. Keep Mac plugged into power.
  2. **System Settings → Battery → Options… →** enable **"Prevent automatic sleeping on power adapter when the display is off"**.
  3. Keep the `ngrok http 5678 --url https://your-saathi-tunnel.ngrok-free.dev` Terminal window open (optionally run `caffeinate -s` in another tab).

---

## 6. Planned Stage 2 Consolidation (Eliminating Local/n8n Hosting)

Whenever ready for true 24/7 WhatsApp uptime with laptop shut down and zero n8n maintenance:
- Port the 7 workflows directly into `web/` on Vercel (`bom1` Mumbai) + Supabase Mumbai (`your-supabase-project-ref`), using `GEMINI_API_KEY` for both `gemini-4-hydrogen` and `gemini-3.8-flash-lite-tts` (native 2-way sync across WhatsApp, Caregiver Dashboard, and `/parent` PWA at `₹0/mo`).
