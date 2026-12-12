# Parent Care Agent — CUJ Lifecycle Spec

*Companion to the Parent Care Agent Product Plan. Status: Draft v0.1. Owner: Rafeek.*

## Section 0: Assumptions, Actors and System Invariants

### 0.1 Assumptions (blocking if wrong)

- A1. Each parent has a separate WhatsApp number. If they share one phone, identity resolution (CUJ B1, F2, F3) breaks and needs a voice-PIN or name-claim model. \[OPEN\]
- A2. Admin = Rafeek (Tokyo, JST). Co-admin = Zoya (Demo City, IST, co-located with parents).
- A3. Channel = WhatsApp Cloud API, one-to-one only. No groups in MVP.
- A4. Primary language = Dakhini (Deccani Urdu), with Telugu–English code-switching expected.
- A5. Spec covers the full lifecycle across all layers. The MVP subset is marked \[MVP\]. Everything else is North Star.

### 0.2 Actors and Permissions

- **Admin:** full read/write; approves document requests; receives all alerts; can pause the agent.
- **Co-admin:** same as admin except removing the admin or deleting the workspace. Fallback approver.
- **Parent:** can read and request own data; can request others' documents (requires owner approval); can opt out at any time.
- **Agent:** no permission to pay, book or send a Class-3 document without a recorded approval token. Enforced in code, not in the prompt.

### 0.3 Data Classification

- **Class 1 (low):** events, birthdays, food preferences. Agent may act autonomously.
- **Class 2 (medium):** appointments, doctor names, medicine names and timings. Read-back confirmation required before write.
- **Class 3 (high):** ID scans (Aadhaar, passport, PAN, licence), bank details. Approval token required. Never sent to groups. Every access logged.
- **Prohibited:** OTPs, passwords, PINs, full card numbers. Agent refuses to collect them and deletes them if received.

### 0.4 Global Invariants (apply to every CUJ)

- **I-1 Idempotency:** every inbound message is keyed on the WhatsApp message ID (wamid). A duplicate webhook delivery is acknowledged with HTTP 200 and dropped.
- **I-2 Fast ack:** the webhook returns 200 within 2s and enqueues the work. Processing is async. No LLM call runs inside the webhook handler.
- **I-3 Confidence bands \[TUNE\]:** HIGH ≥ 0.85 = act with read-back; MED 0.60–0.85 = ask the user to confirm; LOW < 0.60 = do not act, escalate to admin with the transcript.
- **I-4 Quiet hours:** no outbound to parents 21:00–07:00 IST. No non-urgent alerts to admin 23:00–07:00 JST. Emergency (E1) overrides both.
- **I-5 Approval tokens:** single-use, bound to (requester, document, recipient), TTL 12h \[TUNE\].
- **I-6 Audit log:** append-only record of every Class-2 write and every Class-3 read or send.
- **I-7 Kill switch:** admin can pause all outbound in one action. Inbound is still logged.
- **I-8 LLM is untrusted for actions:** the model proposes structured intents. A deterministic policy layer decides execution. Text from images or forwards is never treated as instructions.
- **I-9 Retention:** raw audio deleted after successful transcription, max 24h. Images of invitations and prescriptions deleted after extraction plus confirmation. Class-3 files live only in the Drive vault.
- **I-10 Latency budget:** voice-note round trip (receive → STT → LLM → TTS → send) p50 ≤ 8s, p95 ≤ 20s \[TUNE\]. If the p95 budget is exceeded, send a text "holding" acknowledgment.

## Section 1: CUJ Inventory

**Phase A: Setup and Onboarding**

- A1. Admin creates the family workspace \[MVP\]
- A2. Admin invites a co-admin
- A3. Admin registers a parent profile and phone number \[MVP\]
- A4. Parent receives the first message and gives consent \[MVP\]
- A5. Parent declines or ignores consent \[MVP\]
- A6. Voice and language calibration
- A7. Admin seeds initial data (birthdays, doctors, medicines)

**Phase B: Inbound Ingestion**

- B1. Parent sends a voice note \[MVP\]
- B2. Parent sends an image \[MVP\]
- B3. Parent sends text
- B4. Parent sends unsupported media
- B5. Message arrives from an unregistered number
- B6. Parent forwards a suspicious or scam message
- B7. Parent sends a burst of multiple messages

**Phase C: Events and Invitations**

- C1. Invitation photo becomes a calendar event \[MVP\]
- C2. Duplicate invitation received \[MVP\]
- C3. Parent changes or cancels attendance
- C4. Day-before reminder to the parent \[MVP\]
- C5. Event notification to the kids \[MVP\]
- C6. Conflicting events on the same day

**Phase D: Health Logistics**

- D1. Admin adds an appointment
- D2. Appointment reminder and confirmation
- D3. Parent requests a reschedule
- D4. No reply to a reminder
- D5. Post-visit prescription or report capture
- D6. Refill and overdue-checkup nudge
- D7. Parent mentions a non-emergency symptom

**Phase E: Emergency**

- E1. Emergency phrase detected \[MVP\]
- E2. Emergency escalation goes unacknowledged \[MVP\]

**Phase F: Document Vault**

- F1. Admin uploads and indexes a document
- F2. Parent requests their own document
- F3. Parent requests another member's document
- F4. Admin requests a parent's document under standing consent
- F5. Bank-detail request with step-up verification
- F6. Approval request times out
- F7. Document expiry reminder
- F8. Ambiguous document request

**Phase G: Love Layer**

- G1. Birthday or occasion nudge to a kid
- G2. One-tap order handoff
- G3. Agent learns a preference from conversation

**Phase H: Digest and Oversight**

- H1. Weekly digest to kids \[MVP\]
- H2. Admin corrects a stored fact \[MVP\]
- H3. Admin reviews the audit log
- H4. Parent corrects the agent mid-conversation \[MVP\]

**Phase I: Account Lifecycle**

- I1. Parent opts out ("stop") \[MVP\]
- I2. Data deletion request \[MVP\]
- I3. Parent changes phone number
- I4. Co-admin removal or admin transfer
- I5. Lost or stolen parent phone
- I6. Parent re-opts in after opt-out

**Phase J: System Operations**

- J1. Message template rejected or paused by Meta \[MVP\]
- J2. Upstream outage (Meta, STT, LLM, TTS, Supabase) \[MVP\]
- J3. Cost or rate-limit breach
- J4. Admin activates the kill switch \[MVP\]
- J5. Scheduled job misfires or double-fires

## Section 2: CUJ Specifications

### A1. Admin creates the family workspace

- **Logic:** Admin signs in with Google OAuth. The system creates a family\_id, assigns the Admin role, and stores the admin timezone (JST) and the family timezone (IST) separately. The workspace is created in the paused state until at least one parent consents (A4).
- **Breaks:** OAuth failure → retry with an error code, no partial workspace. A second workspace creation by the same admin → blocked in MVP (one family per admin).
- **Error handling:** Workspace creation is a single transaction. On failure, roll back and show "Setup failed, nothing was saved."
- **False-positive mitigation:** N/A (no inference).
- **Telemetry:** workspace\_created, workspace\_create\_failed{reason}.

### A2. Admin invites a co-admin

- **Logic:** Admin enters the co-admin's email. An invite link (TTL 7 days) is sent. On acceptance with matching Google identity, the role is granted.
- **Breaks:** Invite accepted from a different Google account than invited → reject. Invite expired → admin re-sends.
- **Error handling:** Role grants are logged in the audit log. The parent is notified by voice when a new co-admin is added: "Zoya can now help manage your reminders."
- **False-positive mitigation:** Email must match exactly. No domain-level or fuzzy matching.
- **Telemetry:** coadmin\_invited, coadmin\_accepted, coadmin\_invite\_expired.

### A3. Admin registers a parent profile and phone number

- **Logic:** Admin enters name, relation, phone in E.164 format, preferred language and voice gender. The system validates the format and checks the number is not registered to another family\_id.
- **Breaks:** Number already registered elsewhere → block and show "This number belongs to another family. Contact support." Number not on WhatsApp → only detectable on first send (A4).
- **Error handling:** Profile saved as status=pending\_consent. No outbound is sent except the consent template.
- **False-positive mitigation:** Show a normalised number preview (+91 98xxx xxx12) for admin confirmation before saving, to prevent a mis-typed digit messaging a stranger.
- **Telemetry:** parent\_registered, parent\_register\_conflict.

### A4. Parent receives the first message and gives consent

- **Logic:** System sends an approved utility template with a Dakhini audio intro, stating who set it up, what it does, what it stores, and how to say stop. The parent replies by voice or taps "Yes / Haan". On HIGH-confidence affirmative, status=active and a consent record is stored with timestamp, wamid and transcript.
- **Breaks:** Template delivery fails (number not on WhatsApp, blocked) → status=undeliverable and admin is alerted. Parent replies with a question instead of consent → answer the question, then re-ask consent once.
- **Error handling:** Consent is never inferred from silence. Admin sees per-parent consent status on the dashboard.
- **False-positive mitigation:** A MED or LOW confidence "yes" triggers an explicit second confirmation. Sarcastic or ambiguous replies ("what is this nonsense") are classified as non-consent. Consent requires the reply to come from the registered number itself, never from the admin on the parent's behalf.
- **Telemetry:** consent\_sent, consent\_granted{confidence}, consent\_ambiguous, consent\_undeliverable.

### A5. Parent declines or ignores consent

- **Logic:** An explicit "no" → status=declined, no further outbound, admin notified. No reply in 72h → one follow-up template. No reply in a further 72h → status=dormant, admin notified with a suggestion to explain it in person.
- **Breaks:** Parent later sends a message without having consented → reply with the consent prompt only; process nothing.
- **Error handling:** Maximum 2 consent attempts in total. No automated retries after that.
- **False-positive mitigation:** "Later" or "not now" is classified as deferral, not decline. It's re-asked after 7 days, once.
- **Telemetry:** consent\_declined, consent\_dormant.

### A6. Voice and language calibration

- **Logic:** After consent, the agent asks the parent to say their name and two family names. These are used to build a per-parent custom vocabulary (names, local doctors, town names) passed to STT as phrase hints.
- **Breaks:** STT can't transcribe the calibration sample → the admin types the names manually.
- **Error handling:** Calibration is optional. The product works without it at lower accuracy.
- **False-positive mitigation:** Calibration audio is deleted after vocabulary extraction. No voiceprint is stored in the MVP.
- **Telemetry:** calibration\_completed, calibration\_skipped.

### A7. Admin seeds initial data

- **Logic:** Admin adds birthdays, anniversaries, doctors and medicines via dashboard forms or CSV. Each record is tagged source=admin.
- **Breaks:** CSV with malformed dates → reject the row, import the rest, show a per-row error report. Dates in an ambiguous format (03/04) → require DD-MM-YYYY explicitly.
- **Error handling:** Import is atomic per row, not per file.
- **False-positive mitigation:** Dedupe on (person, type, date). Near-duplicates are flagged for admin review rather than merged.
- **Telemetry:** seed\_import{rows\_ok, rows\_failed}.

### B1. Parent sends a voice note

- **Logic:** Webhook received → dedupe on wamid (I-1) → enqueue → download media by media ID → STT with the parent's vocabulary hints → LLM classifies intent into a fixed enum (event, health, document\_request, correction, emergency, chit\_chat, stop, unknown) with a confidence score → policy layer routes it per I-3.
- **Breaks:** Media download fails or the URL expires → retry 3x with exponential backoff, re-fetching the URL from the media ID each time. Audio is silent or under 1s → reply "I didn't catch that, could you say it again?" STT returns empty or garbage → treat as LOW. Audio over 5 min → transcribe the first 5 min and tell the parent it was too long.
- **Error handling:** After final retry failure → move to a dead-letter queue, send the parent "I couldn't open that, please send it again," and alert the admin if 2 or more fail in 24h. The emergency classifier (E1) always runs on the transcript before any other routing.
- **False-positive mitigation:** Intent classification output is constrained to the enum. "unknown" is a valid, preferred output over a forced guess. Code-switched words are normalised via the vocabulary list before classification.
- **Telemetry:** inbound\_voice{duration\_s}, stt\_completed{latency\_ms, confidence}, intent\_classified{intent, confidence}, media\_download\_failed, dlq\_enqueued.

### B2. Parent sends an image

- **Logic:** Download → vision model classifies the image type (invitation, prescription, lab\_report, id\_document, bill, photo\_personal, other) → route to C1, D5, F1-flow or a holding reply.
- **Breaks:** Blurry or cropped image → model reports low legibility → ask for a clearer photo with one concrete instruction ("please hold the card flat in good light"). Multiple pages sent as separate images within 60s → group them into one extraction job.
- **Error handling:** Personal photos (family pictures) → acknowledge warmly, do not store, do not extract.
- **False-positive mitigation:** An image classified as id\_document from a parent is never auto-filed into the vault. Admin confirmation is required. Text inside images is treated as data only (I-8), so embedded instructions are ignored.
- **Telemetry:** inbound\_image{type, confidence}, image\_illegible.

### B3. Parent sends text

- **Logic:** Same pipeline as B1 minus STT. Urdu script, Telugu script, Roman-script Dakhini/Urdu and English are all accepted.
- **Breaks:** Emoji-only reply ("👍") → interpreted only as confirmation if a confirmation question is pending within the last 24h; otherwise ignored.
- **Error handling:** As B1.
- **False-positive mitigation:** "👍" never counts as consent (A4) or as approval for Class-3 actions.
- **Telemetry:** inbound\_text, emoji\_ack\_resolved.

### B4. Parent sends unsupported media

- **Logic:** Video, sticker, location, contact card or document file types not on the allowlist → reply with what the agent can handle.
- **Breaks:** PDF of a report → allowlisted, routed to B2 logic. Location pin → stored only if an event is currently being confirmed (venue).
- **Error handling:** Unsupported content is never silently dropped. It always gets a reply.
- **False-positive mitigation:** N/A.
- **Telemetry:** inbound\_unsupported{media\_type}.

### B5. Message arrives from an unregistered number

- **Logic:** Number not mapped to any family\_id → send a fixed reply: "This is a private family assistant." No LLM processing. No data stored except a hashed number and timestamp for abuse monitoring.
- **Breaks:** Unknown number claims to be a family member ("this is Dad's new number") → do not link. Route to I3 flow, admin only.
- **Error handling:** More than 10 messages from the same unknown number in 1h → stop replying.
- **False-positive mitigation:** Identity is only ever established by admin action, never by message content.
- **Telemetry:** inbound\_unregistered.

### B6. Parent forwards a suspicious or scam message

- **Logic:** WhatsApp's forwarded flag or content patterns (KYC update, lottery, OTP request, electricity disconnection threat, links) → classify as possible\_scam → reply to the parent in Dakhini/Urdu: "This looks like a common scam. Don't share any OTP or click the link. I've told Rafeek." → alert the admin.
- **Breaks:** Legitimate bank message flagged → admin can mark it as "not a scam", which feeds the review set.
- **Error handling:** The agent never opens links. URL reputation checks are North Star.
- **False-positive mitigation:** The parent message is phrased as "looks like", not "is", and advice is limited to "don't share OTP or click links," which is safe even when the message is genuine. The admin alert includes the original text for human judgment.
- **Telemetry:** scam\_flagged, scam\_marked\_false\_positive.

### B7. Parent sends a burst of multiple messages

- **Logic:** Messages from the same sender within a 45s window \[TUNE\] are aggregated into one context before intent classification. One combined reply is sent.
- **Breaks:** An emergency phrase appears mid-burst → E1 runs per message immediately and is not delayed by the aggregation window.
- **Error handling:** Processing order follows WhatsApp timestamps, not arrival order (webhooks can arrive out of order).
- **False-positive mitigation:** A later message in the burst overrides an earlier one on the same field ("Sunday… no, Saturday").
- **Telemetry:** burst\_aggregated{count}.

### C1. Invitation photo becomes a calendar event

- **Logic:** Extract structured fields: event\_type, host names, date, start time, venue, city. Telugu and English are both supported, including the Telugu calendar (tithi) if printed. The parent gets a voice read-back: "Wedding of X, Sunday 23 November, 11 AM, at Y function hall, Kadapa. Correct?" Only after confirmation is it written with status=confirmed.
- **Breaks:** The date has no year → assume the next future occurrence and state it in the read-back. Only a tithi with no Gregorian date → LOW, escalate to admin. A missing time → store as an all-day event and ask once. Date is in the past → ask "Was this already done?"; do not create a reminder.
- **Error handling:** No reply to the read-back in 24h → store as status=unconfirmed, show it in the digest marked as unverified, and send no reminders for unconfirmed events.
- **False-positive mitigation:** Date and time are read back in words, not digits, to catch 7/1 confusion. Day-of-week is cross-checked against the date. A mismatch (card says Sunday, date is a Monday) → MED, ask explicitly.
- **Telemetry:** event\_extracted{fields\_present, confidence}, event\_confirmed, event\_corrected{field}, event\_unconfirmed\_timeout.

### C2. Duplicate invitation received

- **Logic:** Before creating, match against existing events on (date ± 0 days, host-name similarity ≥ 0.8, same city). On match → "You already have this one, I'll keep it."
- **Breaks:** Same family hosting two events (engagement, then wedding) → different event\_type or date means it's not a duplicate.
- **Error handling:** If uncertain → ask "Is this the same as X on Sunday?"
- **False-positive mitigation:** Never auto-merge on a fuzzy match alone. Merges always need confirmation, except exact image-hash matches.
- **Telemetry:** event\_duplicate\_detected{method}.

### C3. Parent changes or cancels attendance

- **Logic:** "I'm not going to the Kadapa wedding" → resolve which event (if more than one candidate, ask) → status=declined → cancel scheduled reminders → kids see it in the digest.
- **Breaks:** Reference is ambiguous ("that function") → list the up-to-3 nearest candidates by voice and ask.
- **Error handling:** Cancelled reminders are removed transactionally with the status change.
- **False-positive mitigation:** Conditional statements ("I might not go") → status=tentative, not declined. Reminders are kept.
- **Telemetry:** event\_status\_changed{from, to}.

### C4. Day-before reminder to the parent

- **Logic:** Cron at 18:00 IST \[TUNE\] the day before a confirmed event → send the reminder template with a voice note. If the venue is far, add "leave by" time North Star.
- **Breaks:** Template send fails → retry once after 10 min → then alert the admin and co-admin to call instead. Event confirmed less than 24h before start → send the reminder immediately (within quiet-hours rules).
- **Error handling:** Each reminder has a unique job\_id; send is recorded before dispatch to prevent double-send on job retry (see J5).
- **False-positive mitigation:** Reminder is only sent for status=confirmed or tentative, never unconfirmed.
- **Telemetry:** reminder\_sent{type=event}, reminder\_failed, reminder\_acknowledged.

### C5. Event notification to the kids

- **Logic:** On confirmation, push a one-line summary to admin and co-admin. Low-priority events are batched into the digest; same-week events go out immediately, respecting I-4.
- **Breaks:** Kid notification channel fails → event still appears in the dashboard and digest.
- **Error handling:** Kid notifications are best-effort and never block the parent-side flow.
- **False-positive mitigation:** N/A.
- **Telemetry:** kid\_notified{channel}.

### C6. Conflicting events on the same day

- **Logic:** On confirming a new event, check overlaps for the same parent. Overlap → tell the parent "You also have Dr. X at 11 that day" and notify the admin.
- **Breaks:** Missing end times → assume 3h for functions and 1h for appointments \[TUNE\] for overlap checks only.
- **Error handling:** The agent never resolves conflicts itself. Humans decide.
- **False-positive mitigation:** Assumed durations are labelled as assumptions in the message.
- **Telemetry:** conflict\_detected.

### D1. Admin adds an appointment

- **Logic:** Dashboard form: parent, doctor, hospital, date, time, purpose (free text, optional). Stored as Class 2, status=scheduled.
- **Breaks:** Date entered in JST by mistake → the form always displays and stores in IST with an explicit timezone label.
- **Error handling:** Validation rejects past dates unless "log a past visit" is selected.
- **False-positive mitigation:** N/A (human input).
- **Telemetry:** appointment\_created{source=admin}.

### D2. Appointment reminder and confirmation

- **Logic:** T-24h reminder via template: "Tomorrow at 10 AM, Dr. Reddy. Will you go?" Replies are classified as confirm, reschedule (D3) or unclear. T-2h second reminder only if confirmed.
- **Breaks:** Reply is a symptom or complaint ("my knee is worse") → route to D7 and keep the appointment status unchanged.
- **Error handling:** Unclear reply → one clarifying question; still unclear → mark needs\_attention and notify the admin.
- **False-positive mitigation:** "Okay" in response to a reminder confirms receipt, not attendance. Status=acknowledged, not confirmed, unless the reply explicitly says they will go.
- **Telemetry:** appt\_reminder\_sent, appt\_reply{class, confidence}.

### D3. Parent requests a reschedule

- **Logic:** Agent records the request and the parent's preferred time if given → notifies the admin with a drafted message for the clinic → admin approves or handles it. The agent never contacts the clinic in the MVP.
- **Breaks:** Admin doesn't act within 24h → escalate to the co-admin. Appointment is less than 24h away → escalate immediately.
- **Error handling:** Original appointment stays active until the admin changes it, so reminders aren't lost if the reschedule never happens.
- **False-positive mitigation:** The parent is told "I've told Rafeek" rather than "it's rescheduled," so no false sense of completion.
- **Telemetry:** reschedule\_requested, reschedule\_resolved{latency\_h}.

### D4. No reply to a reminder

- **Logic:** No reply 6h after the T-24h reminder → one nudge. No reply by T-3h → alert the co-admin (local) first, then the admin.
- **Breaks:** Message shows as delivered but not read → note this in the alert. Message not delivered → alert immediately; the phone may be off.
- **Error handling:** Silence is never interpreted as confirmation (Invariant). Status=no\_response.
- **False-positive mitigation:** Escalation text is neutral ("Dad hasn't replied about tomorrow's appointment") to avoid alarm, since non-reply is usually benign.
- **Telemetry:** reminder\_no\_response, escalated\_no\_response{to}.

### D5. Post-visit prescription or report capture

- **Logic:** Image classified as prescription or lab report → extract medicine names, dose text as written, frequency, duration, next-visit date, and test names with values. Read back to the admin, not the parent, for confirmation. Parent only gets "Got it, I've sent this to Rafeek."
- **Breaks:** Handwritten prescription illegible → do not extract medicines; store only "prescription received" and ask the admin to transcribe. Medicine name doesn't match a known drug list → flag the field as unverified.
- **Error handling:** Lab values are stored verbatim with units. The agent never computes or comments on whether values are normal.
- **False-positive mitigation:** Medicine extraction always requires admin confirmation before entering the schedule, since a wrong medicine is the highest-severity error in the product. Dose text is stored exactly as printed, never normalised.
- **Telemetry:** rx\_extracted{fields, confidence}, rx\_admin\_confirmed, rx\_field\_corrected, rx\_illegible.

### D6. Refill and overdue-checkup nudge

- **Logic:** From confirmed prescriptions: duration end − 5 days → nudge the admin. From next-visit dates: date passed with no visit logged → nudge the admin.
- **Breaks:** Duration missing from the prescription → no refill nudge for that medicine, flagged in the admin view.
- **Error handling:** Nudges go to the admin, not the parent, in the MVP.
- **False-positive mitigation:** Before nudging, check whether a newer prescription for the same medicine exists. Overdue nudges are suppressed if the admin logged the visit manually.
- **Telemetry:** refill\_nudge\_sent, overdue\_nudge\_sent, nudge\_dismissed{reason}.

### D7. Parent mentions a non-emergency symptom

- **Logic:** Store a dated note ("knee pain mentioned"), reply with empathy and the standard line "Please tell your doctor about this," and include it in the digest. No medical interpretation.
- **Breaks:** The symptom is on the emergency list → route to E1.
- **Error handling:** The same symptom mentioned 3 or more times in 14 days → surface it at the top of the next digest as a repeated mention.
- **False-positive mitigation:** The digest wording reports what was said ("mentioned knee pain on 3 days"), never an assessment ("knee is getting worse").
- **Telemetry:** symptom\_noted, symptom\_repeat\_flagged.

### E1. Emergency phrase detected

- **Logic:** A two-stage detector runs on every inbound before any other routing: (1) deterministic keyword list in Dakhini/Urdu, Telugu and English (fell, chest pain, can't breathe, unconscious, bleeding and equivalents); (2) LLM classifier as a second opinion. Either stage firing triggers the alert: immediate push plus phone-call alert (via Twilio) to the admin and co-admin; reply to the parent: "I've alerted Rafeek and Zoya. If this is serious, call 108 now."
- **Breaks:** Alert channels fail → retry every 60s, up to 5 times, on all channels in parallel. Parent sent the message during STT outage → keyword detection can't run on audio, so any voice note that fails STT during an outage triggers a "couldn't understand Dad's voice note" alert to the co-admin.
- **Error handling:** The product is explicitly not an emergency service. The consent message (A4) and the dashboard state this. E1 bypasses quiet hours, batching and the kill switch.
- **False-positive mitigation:** False positives are accepted by design: recall over precision. Context negation ("Ramu fell last year", "the TV serial had a chest pain scene") is handled by having the admin alert include the transcript, so humans judge in seconds. The parent-facing reply stays calm and doesn't assume the worst. Weekly review of all E1 triggers tunes the keyword list.
- **Telemetry:** emergency\_detected{stage, keyword}, emergency\_alert\_delivered{channel, latency\_s}, emergency\_acknowledged{by, latency\_s}, emergency\_false\_positive\_marked.

### E2. Emergency escalation goes unacknowledged

- **Logic:** No acknowledgment from admin or co-admin within 5 min → repeat the call to both, then to the optional third contact (neighbour or relative) if configured.
- **Breaks:** No third contact configured → keep retrying admin and co-admin every 5 min for 30 min, then stop and log.
- **Error handling:** Acknowledgment = a tap on the alert or a pressed key on the call. Just opening the push notification doesn't count.
- **False-positive mitigation:** An admin can mark it "false alarm," which stops escalation and records the label for E1 tuning.
- **Telemetry:** emergency\_unacked\_escalation{tier}.

### F1. Admin uploads and indexes a document

- **Logic:** Admin uploads to the person's Drive subfolder → system creates an index row: owner, doc\_type, expiry date, Drive file ID, has\_masked\_version. ID numbers are never stored in the index or the database.
- **Breaks:** Doc type can't be detected → admin selects it manually. Expiry missing → field left blank, no expiry reminder.
- **Error handling:** If the Drive write succeeds but the index write fails → reconcile job runs daily, comparing Drive and index.
- **False-positive mitigation:** Extracted expiry date is shown for admin confirmation, never auto-saved.
- **Telemetry:** doc\_indexed{type}, doc\_index\_reconciled.

### F2. Parent requests their own document

- **Logic:** "Send my Aadhaar" → resolve requester = sender's registered identity, document = requester's Aadhaar → send the file one-to-one to the requester's number only.
- **Breaks:** Document not in the vault → "I don't have your Aadhaar yet. I've asked Rafeek to add it." File fetch from Drive fails → retry, then tell the parent and alert the admin.
- **Error handling:** "Send my Aadhaar to the bank manager" → recipient is not the requester → treat as F3 policy (requires admin approval). The agent only ever sends to registered family numbers.
- **False-positive mitigation:** Read back the document type before sending ("Your Aadhaar card, correct?"). Masked Aadhaar is the default version if available.
- **Telemetry:** doc\_requested{self=true, type}, doc\_sent{version}.

### F3. Parent requests another member's document

- **Logic:** "Send Rafeek's Aadhaar" → create an approval request bound to (requester, owner, doc, recipient=requester) → push to the owner with buttons: Send masked / Send full / Deny → on approval, send one-to-one to the requester.
- **Breaks:** Owner is a parent (not an app user) → the approval goes to them by WhatsApp with a voice explanation and reply buttons. Owner unreachable → F6.
- **Error handling:** Every outcome (approved, denied, expired) is reported to the requester.
- **False-positive mitigation:** Name resolution: "Rafeek's" must map to exactly one family member. If two people share a name or nickname, ask. Approval tokens are single-use and recipient-bound, so they can't be replayed to another number.
- **Telemetry:** doc\_approval\_requested, doc\_approval\_decision{decision, latency\_min}.

### F4. Admin requests a parent's document under standing consent

- **Logic:** Standing consent is granted once per parent, by voice, recorded with transcript. The admin's request is fulfilled immediately, and the parent gets a heads-up voice note: "I sent your Aadhaar to Rafeek."
- **Breaks:** Parent revokes standing consent ("don't send my things without asking") → revert to F3 approval flow.
- **Error handling:** Standing consent never covers Class-3 bank details (see F5).
- **False-positive mitigation:** The heads-up is always sent, so the parent can catch unauthorised use of the admin account.
- **Telemetry:** standing\_consent\_granted, standing\_consent\_revoked, doc\_sent{via=standing}.

### F5. Bank-detail request with step-up verification

- **Logic:** Any request for bank account details → requires a fresh dashboard login with Google 2-step verification within the last 10 min, plus owner approval regardless of standing consent.
- **Breaks:** Request arrives via WhatsApp from a parent's phone → never fulfilled from WhatsApp alone; the requester gets "For safety, Rafeek needs to approve this from his app."
- **Error handling:** Account numbers are sent as a document image from the vault, never as text in chat, to keep them out of logs and LLM context.
- **False-positive mitigation:** The LLM never sees account numbers. Retrieval is a deterministic file fetch after the policy check.
- **Telemetry:** bank\_request{stepup\_passed}.

### F6. Approval request times out

- **Logic:** Owner hasn't responded in 2h \[TUNE\] → escalate to the co-admin, who can approve only for masked versions. At 12h → token expires; the requester is told "Rafeek hasn't approved yet, please call him."
- **Breaks:** Owner approves after expiry → reject with "This request expired, ask again."
- **Error handling:** Expired requests are listed in the digest.
- **False-positive mitigation:** Co-admin can't approve full versions of someone else's ID; this limits the blast radius of one compromised account.
- **Telemetry:** approval\_timeout{stage}.

### F7. Document expiry reminder

- **Logic:** From the index: passport at T-180, T-90, T-30 days; licence at T-60, T-30. Reminders go to the admin; the parent is informed only at T-30.
- **Breaks:** Expiry date blank → no reminder, and the doc is listed under "missing expiry" in the admin view.
- **Error handling:** Admin marks it "renewed" → reminder series cancelled; prompt to upload the new file.
- **False-positive mitigation:** Expiry dates are admin-confirmed (F1), so reminders don't fire on misread dates.
- **Telemetry:** expiry\_reminder\_sent{doc\_type, days\_left}.

### F8. Ambiguous document request

- **Logic:** "Send the card" or "send that certificate" → ask which, listing at most 3 options by voice.
- **Breaks:** Two replies still unclear → stop and notify the admin.
- **Error handling:** No Class-3 document is ever sent on a MED or LOW confidence resolution.
- **False-positive mitigation:** The option list is restricted to documents the requester is permitted to receive without approval, to avoid revealing what exists for other members.
- **Telemetry:** doc\_request\_ambiguous{turns}.

### G1. Birthday or occasion nudge to a kid

- **Logic:** T-3 days before a confirmed birthday or anniversary → nudge the kids with the stored favourites ("Mom's birthday is Friday. Her favourite is Pootharekulu from X.").
- **Breaks:** No favourites stored → nudge with the date only, plus a suggestion to add a favourite.
- **Error handling:** Kid dismisses → no repeat for that occasion.
- **False-positive mitigation:** Birthdays are only sourced from admin-entered or parent-confirmed data, never inferred.
- **Telemetry:** occasion\_nudge\_sent, occasion\_nudge\_actioned.

### G2. One-tap order handoff

- **Logic:** Nudge includes a deep link to the restaurant on Swiggy or Zomato with the delivery address pre-set where the app supports it. The kid completes the order and payment in that app. The agent never handles payment.
- **Breaks:** Deep link fails or the restaurant is unavailable → show the shop's phone number.
- **Error handling:** The system can't confirm the order was placed. It asks the kid "Did you order?" once; if yes, it logs it.
- **False-positive mitigation:** The agent never tells the parent a gift is coming, since that would spoil a surprise or promise something that might not happen.
- **Telemetry:** order\_link\_opened, order\_self\_reported.

### G3. Agent learns a preference from conversation

- **Logic:** A parent mentions a preference in passing ("that Kadapa sweet shop is the best") → stored as a candidate preference, shown to the admin for confirmation before becoming a profile fact.
- **Breaks:** Conflicting preferences over time → the newer confirmed one wins; history is kept.
- **Error handling:** Unconfirmed candidates expire after 30 days.
- **False-positive mitigation:** A single mention is stored as "mentioned once", never upgraded to "favourite" without confirmation.
- **Telemetry:** preference\_candidate, preference\_confirmed.

### H1. Weekly digest to kids

- **Logic:** Sunday 20:00 JST \[TUNE\] → a summary for the coming week (events, appointments, expiring documents), the past week (replies, no-responses, symptoms mentioned, scam flags), and items needing action, ordered by priority.
- **Breaks:** Digest generation fails → retry hourly up to 3 times; then send a minimal fallback built from structured data without the LLM.
- **Error handling:** An empty week still sends a short "nothing needs you this week" message, to confirm the system is alive.
- **False-positive mitigation:** Every claim in the digest links to its source record. The LLM summarises structured records only, never raw transcripts, to stop hallucinated events.
- **Telemetry:** digest\_sent, digest\_opened, digest\_item\_clicked, digest\_fallback\_used.

### H2. Admin corrects a stored fact

- **Logic:** Admin edits a record in the dashboard → previous value retained in history → affected reminders rescheduled.
- **Breaks:** Correction changes a date already reminded → send the parent a correction notice: "Correction: the wedding is Saturday, not Sunday."
- **Error handling:** Edits are transactional with reminder rescheduling.
- **False-positive mitigation:** Corrections are logged as labelled errors for the weekly accuracy review.
- **Telemetry:** fact\_corrected{field, source\_of\_error}.

### H3. Admin reviews the audit log

- **Logic:** A filterable list of Class-2 writes and Class-3 reads and sends: who, what, when, approval token.
- **Breaks:** N/A beyond standard load errors.
- **Error handling:** The audit log is append-only; no UI delete.
- **False-positive mitigation:** N/A.
- **Telemetry:** audit\_viewed.

### H4. Parent corrects the agent mid-conversation

- **Logic:** "No, it's Saturday" in response to a read-back → update the field and read back again. Correction after confirmation → update and notify the admin.
- **Breaks:** Correction refers to an unclear earlier item → ask which.
- **Error handling:** More than 2 corrections on the same item → hand off to the admin rather than loop.
- **False-positive mitigation:** Corrections are logged with the original extraction for vocabulary and prompt tuning.
- **Telemetry:** parent\_correction{field, turn}.

### I1. Parent opts out

- **Logic:** "Stop", "bas karo", "aapu", "don't message me" → keyword and LLM detection → immediately pause all outbound to that parent and confirm: "Okay, I'll stop. Say start anytime to resume." Admin is notified.
- **Breaks:** Ambiguous ("stop reminding me about the doctor") → scoped opt-out from that reminder type only; confirm the scope.
- **Error handling:** Opt-out takes effect before any queued message is sent; the queue is checked at dispatch, not at scheduling time.
- **False-positive mitigation:** A full opt-out is confirmed once. Scoped phrases are never escalated to a full opt-out.
- **Telemetry:** optout{scope}.

### I2. Data deletion request

- **Logic:** Parent says "delete everything" or admin triggers it → 24h grace period with a cancel option → hard delete of the parent's records, transcripts, and indexes. Drive vault files are deleted only with explicit admin confirmation, since they may be the family's only copy.
- **Breaks:** Deletion fails mid-way → job is resumable and idempotent; status is visible to the admin.
- **Error handling:** Audit entries are retained in a minimal form (event type, timestamp, no content) per DPDP record-keeping, after legal review \[OPEN\].
- **False-positive mitigation:** The grace period and read-back ("This deletes all your reminders and saved details. Are you sure?") protect against mistaken deletion.
- **Telemetry:** deletion\_requested, deletion\_completed, deletion\_cancelled.

### I3. Parent changes phone number

- **Logic:** Admin updates the number in the dashboard → new number goes through the A4 consent flow → old number is unlinked.
- **Breaks:** Message from an unknown number claiming to be a parent → handled by B5. Never auto-linked.
- **Error handling:** Scheduled reminders pause until the new number consents.
- **False-positive mitigation:** Only admins can change numbers. Parent-initiated change requests are forwarded to the admin.
- **Telemetry:** number\_changed.

### I4. Co-admin removal or admin transfer

- **Logic:** Admin removes the co-admin → revoke all sessions and pending approval tokens issued to them. Admin transfer requires the new admin's acceptance and re-consent from parents.
- **Breaks:** The admin account is lost → recovery via Google account recovery only. No support-led override in the MVP.
- **Error handling:** Pending approvals assigned to a removed co-admin are reassigned to the admin.
- **False-positive mitigation:** Parents get a voice notice on any role change.
- **Telemetry:** role\_changed.

### I5. Lost or stolen parent phone

- **Logic:** Admin marks the number as compromised → immediately revoke standing consents, block all Class-3 requests from that number, pause outbound.
- **Breaks:** Theft is not reported → anomaly rule: a Class-3 request from a parent number for a document never requested before, or more than 2 Class-3 requests in 1h → require admin approval and alert.
- **Error handling:** Recovery follows I3.
- **False-positive mitigation:** The anomaly rule only adds an approval step; it never blocks the parent's own non-Class-3 use.
- **Telemetry:** number\_compromised, class3\_anomaly\_flagged.

### I6. Parent re-opts in

- **Logic:** "Start" from an opted-out parent → confirm, re-activate, resume future reminders. Reminders that would have fired during the opt-out period are not sent retroactively.
- **Breaks:** Re-opt-in after full deletion → treated as new onboarding (A4).
- **Error handling:** Admin is notified.
- **False-positive mitigation:** Re-opt-in requires an explicit phrase, not any inbound message.
- **Telemetry:** optin\_resumed.

### J1. Message template rejected or paused by Meta

- **Logic:** Template status webhooks are monitored. Status ≠ APPROVED → all jobs using it switch to a fallback template if one exists; otherwise alert the admin and route reminders to a human ("Please remind Dad yourself: …").
- **Breaks:** Template quality rating drops (users blocking or reporting) → reduce send frequency and alert.
- **Error handling:** Maintain at least 2 approved templates per reminder type.
- **False-positive mitigation:** N/A.
- **Telemetry:** template\_status\_changed{template, status}, reminder\_fallback\_human.

### J2. Upstream outage

- **Logic:** Per dependency: Meta down → queue outbound, retry with backoff for up to 6h, then human fallback. STT down → hold audio (within 24h retention) and retry; tell the parent "I'll get back to you shortly." LLM down → structured-only flows continue (cron reminders still send); inbound waits. TTS down → send text instead of voice. Supabase down → webhook still acks and writes to a durable queue.
- **Breaks:** Outage longer than the WhatsApp 24h customer-service window → replies need templates; queued free-form replies are discarded and replaced with a template.
- **Error handling:** Health checks every 5 min; admin gets a single outage notice, not one per failed message.
- **False-positive mitigation:** E1 keyword detection runs on text without the LLM, so emergency detection survives LLM outages (not STT outages; see E1).
- **Telemetry:** dependency\_down{service, duration\_min}.

### J3. Cost or rate-limit breach

- **Logic:** Per-family daily caps: LLM calls, STT minutes, outbound templates \[TUNE\]. At 80% → admin warning. At 100% → stop non-critical processing; reminders and E1 continue.
- **Breaks:** A loop bug sends repeated messages → circuit breaker: more than 10 outbound to one number in 1h halts outbound to that number.
- **Error handling:** Circuit-breaker trips page the admin.
- **False-positive mitigation:** N/A.
- **Telemetry:** budget\_threshold{pct}, circuit\_breaker\_tripped.

### J4. Admin activates the kill switch

- **Logic:** One action pauses all outbound for the family except E1 alerts to kids. Inbound is still logged and acknowledged with "The assistant is paused right now."
- **Breaks:** Resume → queued non-expired items are shown to the admin for review before sending; nothing auto-flushes.
- **Error handling:** Kill-switch state is checked at dispatch time.
- **False-positive mitigation:** N/A.
- **Telemetry:** killswitch\_on, killswitch\_off.

### J5. Scheduled job misfires or double-fires

- **Logic:** Every scheduled send has a deterministic job\_id = hash(record\_id, reminder\_type, scheduled\_time). Before dispatch, insert into sent\_log with a unique constraint on job\_id; a conflict means it was already sent.
- **Breaks:** Cron missed (platform outage) → on recovery, catch-up sends only if still before the event start time; otherwise mark as missed and include in the digest.
- **Error handling:** Missed-reminder count above 0 in a week is a pilot guardrail violation.
- **False-positive mitigation:** N/A.
- **Telemetry:** job\_double\_fire\_prevented, reminder\_missed.

## Section 3: Open Questions

- Q1. One phone or two for the parents? (A1)
- Q2. Which single MVP layer ships first? Proposed: events (C1–C5) plus emergency (E1–E2) plus lifecycle (I1, I2) plus ops (J1, J2, J4).
- Q3. Kill criteria for the pilot at week 2 and week 4 \[INSERT\].
- Q4. Is a third emergency contact (neighbour or relative) acceptable to the family?
- Q5. Legal check on Aadhaar handling and DPDP retention for audit logs.

