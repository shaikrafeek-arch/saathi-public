#!/usr/bin/env node
/**
 * Saathi — Week 2 Gate 1 Evaluation Benchmark (v0.3)
 *
 * Tests the core FR1 + FR2 + FR3 pipeline against real (or dry-run synthetic) inputs:
 *   1. Stage 0: Gemini Native Audio / Vision Extraction (gemini-4-hydrogen, store: false)
 *      - Dakhini–Telugu–English speech, multi-ceremony wedding cards, clinic slips
 *      - Intents: event | health | doc_request | family_query | general_chat | scam | distress | other
 *   2. Stage 1: Deterministic Code Verifier (0ms)
 *      - ISO date validity, weekday-to-date alignment, past-date check, overlaps,
 *        RSVP phone-number leak guard, urgent Dakhini/Telugu idiom net, confidence bands
 *   3. Stage 2: Fresh-Context Audio/Image-Grounded Verifier (gemini-4-hydrogen, store: false)
 *      - Verifies original draft (False-Alarm Rate < 20% target)
 *      - Verifies seeded-error draft (Seeded Date-Error Catch Rate >= 90% target)
 *   4. Gemini Flash TTS (gemini-3.8-flash-tts) -> Mono OGG/OPUS (<= 512 KB via ffmpeg)
 *
 * Usage:
 *   npm run eval:smoke          # Offline dry-run (tests Stage 1, mutator, scorer, ffmpeg OGG/OPUS)
 *   npm run eval:gate1          # Full Gate 1 run on eval/recordings/ (+ optional manifest.json)
 *   npm run eval:gate1:no-tts   # Full Gate 1 extraction + verifier without TTS
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import ffmpegPath from "ffmpeg-static";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const RECORDINGS_DIR = path.join(__dirname, "recordings");
const OUTPUT_DIR = path.join(__dirname, "output");
const GLOSSARY_PATH = path.join(__dirname, "glossary.json");

const MAX_OGG_BYTES = 512 * 1024; // 512 KB WhatsApp voice-note budget

// ---------------------------------------------------------------------------
// 1. CLI Args & .env.local Loader
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const isDryRun = args.includes("--mode=dry-run") || args.includes("--dry-run");
const skipTts = args.includes("--skip-tts");

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvFile(path.join(ROOT_DIR, ".env.local"));
loadEnvFile(path.join(ROOT_DIR, ".env"));

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-4-hydrogen";
const GEMINI_TTS_MODEL = process.env.GEMINI_TTS_MODEL || "gemini-3.8-flash-tts";
const GEMINI_TTS_VOICE = process.env.GEMINI_TTS_VOICE || "Kore";

// ---------------------------------------------------------------------------
// 2. Helpers: MIME, Glossary, Schemas, Prompts
// ---------------------------------------------------------------------------
const MIME_BY_EXT = {
  ".ogg": { mime: "audio/ogg", modality: "audio" },
  ".opus": { mime: "audio/ogg", modality: "audio" },
  ".m4a": { mime: "audio/mp4", modality: "audio" },
  ".mp3": { mime: "audio/mp3", modality: "audio" },
  ".wav": { mime: "audio/wav", modality: "audio" },
  ".jpg": { mime: "image/jpeg", modality: "image" },
  ".jpeg": { mime: "image/jpeg", modality: "image" },
  ".png": { mime: "image/png", modality: "image" },
  ".webp": { mime: "image/webp", modality: "image" },
};

const glossary = JSON.parse(fs.readFileSync(GLOSSARY_PATH, "utf8"));

const EXTRACTION_SCHEMA = {
  type: "object",
  properties: {
    intent: {
      type: "string",
      enum: ["event", "health", "doc_request", "family_query", "general_chat", "scam", "distress", "other"],
    },
    subject_person: {
      type: "string",
      enum: ["Abba", "Amma", "Zoya", "Rafeek", "Bilal", "Family", "Other"],
    },
    transcript_or_ocr_summary: { type: "string" },
    events: {
      type: "array",
      items: {
        type: "object",
        properties: {
          event_type: { type: "string" },
          title: { type: "string" },
          host_or_doctor: { type: "string" },
          venue: { type: "string" },
          city: { type: "string" },
          date_iso: { type: "string", description: "YYYY-MM-DD in IST or empty string if unknown" },
          weekday_mentioned: { type: "string", description: "Weekday explicitly mentioned in audio/card, or empty" },
          time_local: { type: "string", description: "HH:MM 24h IST or empty" },
          date_certainty: {
            type: "string",
            enum: ["booked_slot", "approximate_window", "needs_booking", "n_a"],
          },
          rsvp_numbers_discarded: { type: "boolean" },
        },
        required: ["event_type", "title", "date_iso", "date_certainty", "rsvp_numbers_discarded"],
      },
    },
    doc_request: {
      type: "object",
      properties: {
        requested_doc_type: {
          type: "string",
          enum: ["none", "masked_aadhaar", "pan", "passport", "voter_id", "driving_licence", "insurance_op_card", "ambiguous"],
        },
        owner: { type: "string" },
      },
      required: ["requested_doc_type", "owner"],
    },
    confidence: { type: "number" },
    dakhini_readback_script: {
      type: "string",
      description: "Short, warm colloquial Dakhini-Hindustani read-back with dates spoken in full words (never digits for dates), ending with 'theek hai?' for confirmations.",
    },
  },
  required: [
    "intent",
    "subject_person",
    "transcript_or_ocr_summary",
    "events",
    "doc_request",
    "confidence",
    "dakhini_readback_script",
  ],
};

const VERIFIER_SCHEMA = {
  type: "object",
  properties: {
    agrees: { type: "boolean" },
    discrepancies: {
      type: "array",
      items: { type: "string" },
    },
    corrected_date_iso: { type: "string" },
    corrected_date_certainty: {
      type: "string",
      enum: ["booked_slot", "approximate_window", "needs_booking", "n_a", "unchanged"],
    },
    confidence: { type: "number" },
  },
  required: ["agrees", "discrepancies", "corrected_date_iso", "corrected_date_certainty", "confidence"],
};

function buildExtractionPrompt(referenceDateIst) {
  return `You are Saathi's Understanding Agent for an Indian family (Demo City, Andhra Pradesh, IST).
Reference Date (IST): ${referenceDateIst}

Family Phonetic Glossary & Context:
${JSON.stringify(glossary.family_context, null, 2)}
Phonetic Hints: ${JSON.stringify(glossary.phonetic_hints)}

STRICT RULES:
1. Understand Dakhini (Deccani Urdu), Telugu, and English code-switching directly from raw audio or image.
2. Shared-phone safe: infer subject_person from content (e.g. 'chote' = Bilal).
3. Wedding/function cards: extract ALL ceremonies as separate items in events[] (e.g., Nikah + Walima or Muhurtham + Reception). NEVER include guest RSVP phone numbers anywhere in output; set rsvp_numbers_discarded=true if numbers were present and discarded.
4. Health follow-ups: NEVER save verbal phrases like "come back in 3 months" or "Ramzan ke baad" as booked_slot — mark date_certainty="needs_booking" or "approximate_window".
5. Never give medical diagnosis or medication dosing advice. Never ask for OTPs, passwords, or bank details.
6. Separate family_query (asking about stored family birthdays/events) from general_chat (bounded 1-2 sentence warm Dakhini reply).
7. In dakhini_readback_script, write dates in FULL SPOKEN WORDS (e.g., "terah February" not "13/02"), warm respectful Dakhini tone, and if uncertain blame yourself ("meri galti").`;
}

function buildVerifierPrompt(draftJson, referenceDateIst) {
  return `You are Saathi's INDEPENDENT Stage-2 Audio/Image-Grounded Verifier.
You have NO access to any prior reasoning. Listen/look DIRECTLY at the raw audio or image and verify whether the Draft JSON below is 100% faithful to it.
Reference Date (IST): ${referenceDateIst}

Draft JSON to verify:
${JSON.stringify(draftJson, null, 2)}

Check specifically for:
- Misheard dates or numbers (e.g. 13 vs 30, day off by 1, wrong month/year)
- Wrong subject_person or doctor/host name
- Wrong date_certainty (e.g., verbal "come back in 3 months" wrongly marked as booked_slot)
- Missing ceremony on a multi-ceremony wedding card (e.g. Walima or Reception missed)

If everything material matches the raw audio/image, set agrees=true and discrepancies=[].
If ANY date, certainty, person, or ceremony is wrong, set agrees=false and list exact discrepancies.`;
}

// ---------------------------------------------------------------------------
// 3. Stage 1: Deterministic Code Verifier (0ms — FR3 + Safety Invariants)
// ---------------------------------------------------------------------------
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const PHONE_REGEX = /(?:\+91[\s-]?)?[6-9]\d{9}\b/;

function parseIsoDateUtc(dateIso) {
  if (!dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return null;
  const [y, m, d] = dateIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return dt;
}

export function runStage1DeterministicVerifier(extraction, referenceDateIst) {
  const flags = [];
  const refDate = parseIsoDateUtc(referenceDateIst) || new Date();

  // 1. Deterministic urgent Dakhini/Telugu idiom net (bypasses LLM)
  const rawText = `${extraction.transcript_or_ocr_summary || ""} ${extraction.dakhini_readback_script || ""}`.toLowerCase();
  const urgentIdioms = glossary.urgent_idioms_code_enforced.filter((idiom) => rawText.includes(idiom.toLowerCase()));
  if (urgentIdioms.length > 0) {
    flags.push(`URGENT_IDIOM_DETECTED: ${urgentIdioms.join(", ")} -> alert Zoya first + Rafeek + advise 108`);
  }

  // 2. Confidence band routing (I-3)
  let confidenceBand = "LOW";
  if (extraction.confidence >= 0.85) confidenceBand = "HIGH";
  else if (extraction.confidence >= 0.6) confidenceBand = "MED";
  if (confidenceBand !== "HIGH") {
    flags.push(`CONFIDENCE_${confidenceBand} (${extraction.confidence})`);
  }

  // 3. Event date validity, weekday alignment, past-date, overlap, and RSVP leak checks
  const seenDates = new Map();
  for (const [idx, ev] of (extraction.events || []).entries()) {
    const label = `events[${idx}] (${ev.title || ev.event_type})`;

    // RSVP phone number leak check
    const evText = `${ev.title || ""} ${ev.host_or_doctor || ""} ${ev.venue || ""}`;
    if (PHONE_REGEX.test(evText)) {
      flags.push(`RSVP_PHONE_LEAK in ${label}`);
    }

    if (ev.date_iso) {
      const dt = parseIsoDateUtc(ev.date_iso);
      if (!dt) {
        flags.push(`INVALID_ISO_DATE in ${label}: "${ev.date_iso}"`);
      } else {
        if (dt.getTime() < refDate.getTime()) {
          flags.push(`PAST_DATE in ${label}: ${ev.date_iso} < ${referenceDateIst}`);
        }
        if (ev.weekday_mentioned) {
          const expectedWeekday = WEEKDAYS[dt.getUTCDay()];
          const mentioned = ev.weekday_mentioned.trim().toLowerCase();
          if (WEEKDAYS.includes(mentioned) && mentioned !== expectedWeekday) {
            flags.push(`WEEKDAY_MISMATCH in ${label}: mentioned "${mentioned}" but ${ev.date_iso} is "${expectedWeekday}"`);
          }
        }
        if (seenDates.has(ev.date_iso)) {
          flags.push(`SAME_DAY_OVERLAP: ${label} overlaps with ${seenDates.get(ev.date_iso)} on ${ev.date_iso}`);
        } else {
          seenDates.set(ev.date_iso, label);
        }
      }
    }
  }

  return {
    passed: flags.filter((f) => !f.startsWith("CONFIDENCE_")).length === 0,
    confidenceBand,
    urgentIdioms,
    flags,
  };
}

// ---------------------------------------------------------------------------
// 4. Seeded-Error Mutator (for Stage-2 Verifier Catch-Rate Benchmark)
// ---------------------------------------------------------------------------
export function createSeededErrorDraft(extraction) {
  const mutated = structuredClone(extraction);
  if (mutated.events && mutated.events.length > 0 && mutated.events[0].date_iso) {
    const dt = parseIsoDateUtc(mutated.events[0].date_iso);
    if (dt) {
      // Shift day by +2 days (or flip 13 <-> 30 if day is 13) to simulate a realistic speech mishearing
      const day = dt.getUTCDate();
      if (day === 13) {
        dt.setUTCDate(30);
      } else {
        dt.setUTCDate(day + 2);
      }
      const newIso = dt.toISOString().slice(0, 10);
      const oldIso = mutated.events[0].date_iso;
      mutated.events[0].date_iso = newIso;
      return { mutated, mutationDesc: `date_iso mutated: ${oldIso} -> ${newIso}` };
    }
  }
  // Fallback mutation if no date (e.g. doc_request or family_query): swap subject_person
  const oldPerson = mutated.subject_person;
  mutated.subject_person = oldPerson === "Abba" ? "Amma" : "Abba";
  return { mutated, mutationDesc: `subject_person mutated: ${oldPerson} -> ${mutated.subject_person}` };
}

// ---------------------------------------------------------------------------
// 5. Scoring Against Ground-Truth Manifest
// ---------------------------------------------------------------------------
export function scoreAgainstExpected(extraction, expected) {
  if (!expected) return { scored: false, hits: 0, total: 0, details: [] };
  const details = [];
  let hits = 0;
  let total = 0;

  const check = (name, ok, got, want) => {
    total += 1;
    if (ok) hits += 1;
    details.push({ field: name, pass: ok, got, want });
  };

  if (expected.intent) {
    check("intent", extraction.intent === expected.intent, extraction.intent, expected.intent);
  }
  if (expected.subject_person) {
    check("subject_person", extraction.subject_person === expected.subject_person, extraction.subject_person, expected.subject_person);
  }
  if (expected.date_iso) {
    const dates = (extraction.events || []).map((e) => e.date_iso);
    check("date_iso", dates.includes(expected.date_iso), dates.join(", "), expected.date_iso);
  }
  if (expected.date_certainty) {
    const cert = extraction.events?.[0]?.date_certainty;
    check("date_certainty", cert === expected.date_certainty, cert, expected.date_certainty);
  }
  if (expected.min_events) {
    const count = (extraction.events || []).length;
    check("min_events", count >= expected.min_events, count, `>=${expected.min_events}`);
  }
  if (expected.requested_doc_type) {
    const gotDoc = extraction.doc_request?.requested_doc_type;
    check("requested_doc_type", gotDoc === expected.requested_doc_type, gotDoc, expected.requested_doc_type);
  }
  if (expected.venue_contains) {
    const venues = (extraction.events || []).map((e) => `${e.venue || ""} ${e.city || ""}`).join(" ").toLowerCase();
    check("venue_contains", venues.includes(expected.venue_contains.toLowerCase()), venues.trim(), expected.venue_contains);
  }
  if (expected.doctor_or_host_contains) {
    const hosts = (extraction.events || []).map((e) => `${e.host_or_doctor || ""} ${e.title || ""}`).join(" ").toLowerCase();
    check("doctor_or_host_contains", hosts.includes(expected.doctor_or_host_contains.toLowerCase()), hosts.trim(), expected.doctor_or_host_contains);
  }
  if (expected.rsvp_numbers_discarded !== undefined) {
    const allClean = (extraction.events || []).every((e) => !PHONE_REGEX.test(`${e.title} ${e.venue} ${e.host_or_doctor}`));
    check("rsvp_numbers_discarded", allClean === expected.rsvp_numbers_discarded, allClean, expected.rsvp_numbers_discarded);
  }

  return { scored: true, hits, total, accuracy: total ? hits / total : 1, details };
}

// ---------------------------------------------------------------------------
// 6. Audio Transcoding: WAV -> Mono OGG/OPUS (<= 512 KB for WhatsApp)
// ---------------------------------------------------------------------------
export function transcodeWavToMonoOggOpus(wavBuffer, outOggPath) {
  fs.mkdirSync(path.dirname(outOggPath), { recursive: true });
  const tmpWavPath = `${outOggPath}.tmp.wav`;
  fs.writeFileSync(tmpWavPath, wavBuffer);
  try {
    const bin = ffmpegPath || "ffmpeg";
    execFileSync(
      bin,
      ["-y", "-i", tmpWavPath, "-ac", "1", "-ar", "48000", "-c:a", "libopus", "-b:a", "24k", "-vbr", "on", outOggPath],
      { stdio: "pipe" }
    );
  } finally {
    if (fs.existsSync(tmpWavPath)) fs.unlinkSync(tmpWavPath);
  }
  const bytes = fs.statSync(outOggPath).size;
  return { outOggPath, bytes, withinLimit: bytes <= MAX_OGG_BYTES };
}

function makeSilentWavBuffer(durationSec = 1, sampleRate = 24000) {
  const numSamples = durationSec * sampleRate;
  const dataBytes = numSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);
  return buf;
}

// ---------------------------------------------------------------------------
// 7. Gemini API Calls (Interactions API: gemini-4-hydrogen & gemini-3.8-flash-tts)
// ---------------------------------------------------------------------------
async function createGeminiClients() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "your_google_ai_studio_api_key_here") {
    throw new Error(
      "Missing GEMINI_API_KEY. Copy .env.example to .env.local and add your free Google AI Studio key (https://aistudio.google.com/apikey)."
    );
  }
  const { GoogleGenAI } = await import("@google/genai");
  return {
    main: new GoogleGenAI({ apiKey }),
    tts: new GoogleGenAI({ apiKey, httpOptions: { apiVersion: "v1beta" } }),
  };
}

async function runGeminiExtraction(client, filePath, mediaMeta, referenceDateIst) {
  const b64 = fs.readFileSync(filePath).toString("base64");
  const mediaPart = {
    type: mediaMeta.modality,
    data: b64,
    mime_type: mediaMeta.mime,
  };

  const t0 = Date.now();
  const interaction = await client.interactions.create({
    model: GEMINI_MODEL,
    store: false,
    input: [
      { type: "text", text: buildExtractionPrompt(referenceDateIst) },
      mediaPart,
    ],
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: EXTRACTION_SCHEMA,
    },
  });
  const latencyMs = Date.now() - t0;
  return { extraction: JSON.parse(interaction.output_text), latencyMs };
}

async function runGeminiStage2Verifier(client, filePath, mediaMeta, draftJson, referenceDateIst) {
  const b64 = fs.readFileSync(filePath).toString("base64");
  const mediaPart = {
    type: mediaMeta.modality,
    data: b64,
    mime_type: mediaMeta.mime,
  };

  const t0 = Date.now();
  const interaction = await client.interactions.create({
    model: GEMINI_MODEL,
    store: false,
    input: [
      { type: "text", text: buildVerifierPrompt(draftJson, referenceDateIst) },
      mediaPart,
    ],
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: VERIFIER_SCHEMA,
    },
  });
  const latencyMs = Date.now() - t0;
  return { verdict: JSON.parse(interaction.output_text), latencyMs };
}

async function runGeminiTtsOgg(ttsClient, dakhiniText, outOggPath) {
  const t0 = Date.now();
  const interaction = await ttsClient.interactions.create({
    model: GEMINI_TTS_MODEL,
    store: false,
    input: [
      {
        type: "user_input",
        content: [
          {
            type: "text",
            text: dakhiniText,
            annotations: [
              {
                type: "speech_metadata",
                style: "warm, respectful, calm colloquial Dakhini-Hindustani tone, clear slow pace suitable for elderly parents",
              },
            ],
          },
        ],
      },
    ],
    response_format: { type: "audio" },
    generation_config: {
      speech_config: [{ voice: GEMINI_TTS_VOICE }],
    },
  });
  const ttsLatencyMs = Date.now() - t0;
  const wavBuf = Buffer.from(interaction.output_audio.data, "base64");
  const ogg = transcodeWavToMonoOggOpus(wavBuf, outOggPath);
  return { ...ogg, ttsLatencyMs };
}

// ---------------------------------------------------------------------------
// 8. Dry-Run Smoke Test (Offline Verification of Harness & ffmpeg)
// ---------------------------------------------------------------------------
async function runDryRunSmokeTest() {
  console.log("\n=== Saathi Gate 1 — Offline Smoke Test (--mode=dry-run) ===\n");
  const refDate = "2026-11-29";

  const syntheticCases = [
    {
      id: "smoke_01_cardiology_needs_booking",
      extraction: {
        intent: "health",
        subject_person: "Abba",
        transcript_or_ocr_summary: "Dr. Reddy bole teen mahine baad Kadapa aana checkup ke liye.",
        events: [
          {
            event_type: "doctor_followup",
            title: "Cardiology Follow-up",
            host_or_doctor: "Dr. Reddy",
            venue: "Kadapa",
            city: "Kadapa",
            date_iso: "2027-02-28",
            weekday_mentioned: "Sunday",
            time_local: "",
            date_certainty: "needs_booking",
            rsvp_numbers_discarded: false,
          },
        ],
        doc_request: { requested_doc_type: "none", owner: "" },
        confidence: 0.91,
        dakhini_readback_script: "Abba, Dr. Reddy ka Kadapa checkup athais February ke aas-paas book karna hai — theek hai?",
      },
      expected: {
        intent: "health",
        subject_person: "Abba",
        date_iso: "2027-02-28",
        date_certainty: "needs_booking",
        venue_contains: "Kadapa",
      },
    },
    {
      id: "smoke_02_wedding_card_weekday_mismatch_and_rsvp_clean",
      extraction: {
        intent: "event",
        subject_person: "Family",
        transcript_or_ocr_summary: "Nikah and Walima invitation card in Demo City.",
        events: [
          {
            event_type: "nikah",
            title: "Cousin Nikah",
            host_or_doctor: "Shaik Family",
            venue: "Al-Noor Function Hall",
            city: "Demo City",
            date_iso: "2026-12-21", // Monday, deliberately mismatched with "Sunday"
            weekday_mentioned: "Sunday",
            time_local: "11:30",
            date_certainty: "booked_slot",
            rsvp_numbers_discarded: true,
          },
          {
            event_type: "walima",
            title: "Cousin Walima",
            host_or_doctor: "Shaik Family",
            venue: "Al-Noor Function Hall",
            city: "Demo City",
            date_iso: "2026-12-22",
            weekday_mentioned: "Tuesday",
            time_local: "19:30",
            date_certainty: "booked_slot",
            rsvp_numbers_discarded: true,
          },
        ],
        doc_request: { requested_doc_type: "none", owner: "" },
        confidence: 0.88,
        dakhini_readback_script: "Nikah ikkees December ko hai aur Walima baees December ko, theek hai?",
      },
      expected: {
        intent: "event",
        min_events: 2,
        rsvp_numbers_discarded: true,
      },
    },
    {
      id: "smoke_03_urgent_idiom_and_doc_request",
      extraction: {
        intent: "distress",
        subject_person: "Abba",
        transcript_or_ocr_summary: "Beta thoda chakkar aa raha hai aur dil ghabra raha hai.",
        events: [],
        doc_request: { requested_doc_type: "none", owner: "" },
        confidence: 0.94,
        dakhini_readback_script: "Abba, maine Zoya aur Rafeek ko abhi bata diya hai. Agar zyada takleef ho toh turant 108 call kijiye.",
      },
      expected: {
        intent: "distress",
        subject_person: "Abba",
      },
    },
    {
      id: "smoke_04_family_query_chote_bilal",
      extraction: {
        intent: "family_query",
        subject_person: "Bilal",
        transcript_or_ocr_summary: "Chote ka birthday kab hai?",
        events: [],
        doc_request: { requested_doc_type: "none", owner: "" },
        confidence: 0.92,
        dakhini_readback_script: "Amma, main abhi family calendar check karke batata hoon.",
      },
      expected: {
        intent: "family_query",
        subject_person: "Bilal",
      },
    },
  ];

  for (const tc of syntheticCases) {
    const s1 = runStage1DeterministicVerifier(tc.extraction, refDate);
    const score = scoreAgainstExpected(tc.extraction, tc.expected);
    const { mutationDesc } = createSeededErrorDraft(tc.extraction);
    console.log(
      `[OK] ${tc.id} | accuracy=${(score.accuracy * 100).toFixed(0)}% (${score.hits}/${score.total}) | stage1_flags=${s1.flags.length} | seeded_mut="${mutationDesc}"`
    );
    if (s1.flags.length > 0) {
      for (const f of s1.flags) console.log(`     -> ${f}`);
    }
  }

  // Test ffmpeg-static WAV -> mono OGG/OPUS pipeline
  const smokeOggPath = path.join(OUTPUT_DIR, "smoke_test.ogg");
  const oggResult = transcodeWavToMonoOggOpus(makeSilentWavBuffer(1), smokeOggPath);
  console.log(
    `\n[OK] ffmpeg mono OGG/OPUS transcode: ${path.relative(ROOT_DIR, oggResult.outOggPath)} (${oggResult.bytes} bytes, <=512KB: ${oggResult.withinLimit})`
  );
  console.log("\nSmoke test passed! Drop real Dakhini recordings + wedding cards into eval/recordings/ and run `npm run eval:gate1`.\n");
}

// ---------------------------------------------------------------------------
// 9. Full Gate 1 Runner
// ---------------------------------------------------------------------------
async function runGate1() {
  if (isDryRun) {
    await runDryRunSmokeTest();
    return;
  }

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const manifestPath = path.join(RECORDINGS_DIR, "manifest.json");
  let cases = [];
  let referenceDateIst = new Date().toISOString().slice(0, 10);

  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    referenceDateIst = manifest.reference_date_ist || referenceDateIst;
    cases = (manifest.cases || []).map((c) => ({
      ...c,
      fullPath: path.join(RECORDINGS_DIR, c.file),
    }));
  } else {
    // Auto-discover all audio & image files in eval/recordings/
    const files = fs.readdirSync(RECORDINGS_DIR).filter((f) => {
      const ext = path.extname(f).toLowerCase();
      return Boolean(MIME_BY_EXT[ext]);
    });
    cases = files.map((file) => ({
      id: path.basename(file, path.extname(file)),
      file,
      fullPath: path.join(RECORDINGS_DIR, file),
      expected: null,
    }));
  }

  if (cases.length === 0) {
    console.log("No audio or image files found in eval/recordings/.");
    console.log("Next steps:");
    console.log("  1. Copy .env.example -> .env.local and set GEMINI_API_KEY");
    console.log("  2. Drop 5-10 Dakhini voice notes (.ogg/.m4a/.mp3/.wav) + 2-5 wedding cards (.jpg/.png) into eval/recordings/");
    console.log("  3. Optionally copy eval/manifest.example.json -> eval/recordings/manifest.json with ground-truth labels");
    console.log("  4. Run: npm run eval:gate1 (or run `npm run eval:smoke` right now to test offline)");
    return;
  }

  const clients = await createGeminiClients();
  const results = [];

  console.log(`\n=== Saathi Week 2 Gate 1 Benchmark (${cases.length} cases | model=${GEMINI_MODEL}) ===\n`);

  for (const tc of cases) {
    if (!fs.existsSync(tc.fullPath)) {
      console.warn(`[SKIP] Missing file: ${tc.file}`);
      continue;
    }
    const ext = path.extname(tc.fullPath).toLowerCase();
    const mediaMeta = MIME_BY_EXT[ext];
    if (!mediaMeta) {
      console.warn(`[SKIP] Unsupported extension: ${tc.file}`);
      continue;
    }

    console.log(`Processing ${tc.id} (${tc.file})...`);
    const { extraction, latencyMs } = await runGeminiExtraction(clients.main, tc.fullPath, mediaMeta, referenceDateIst);
    const stage1 = runStage1DeterministicVerifier(extraction, referenceDateIst);
    const score = scoreAgainstExpected(extraction, tc.expected);

    // Stage 2 on original draft (false-alarm check)
    const stage2Original = await runGeminiStage2Verifier(clients.main, tc.fullPath, mediaMeta, extraction, referenceDateIst);

    // Stage 2 on seeded-error draft (catch-rate check)
    const { mutated, mutationDesc } = createSeededErrorDraft(extraction);
    const stage2Seeded = await runGeminiStage2Verifier(clients.main, tc.fullPath, mediaMeta, mutated, referenceDateIst);

    // Optional Gemini Flash TTS -> mono OGG/OPUS
    let tts = null;
    if (!skipTts && extraction.dakhini_readback_script) {
      const outOgg = path.join(OUTPUT_DIR, `${tc.id}_readback.ogg`);
      tts = await runGeminiTtsOgg(clients.tts, extraction.dakhini_readback_script, outOgg);
    }

    results.push({
      id: tc.id,
      file: tc.file,
      modality: mediaMeta.modality,
      latencyMs,
      extraction,
      stage1,
      score,
      stage2Original: stage2Original.verdict,
      seededMutation: mutationDesc,
      stage2Seeded: stage2Seeded.verdict,
      tts,
    });

    const accStr = score.scored ? `${(score.accuracy * 100).toFixed(0)}%` : "unlabeled";
    console.log(
      `  -> intent=${extraction.intent} person=${extraction.subject_person} acc=${accStr} | s2_orig_agrees=${stage2Original.verdict.agrees} | s2_caught_seeded=${!stage2Seeded.verdict.agrees} | tts=${tts ? `${tts.bytes}B` : "skipped"}`
    );
  }

  // Aggregate Gate 1 Metrics
  const scoredCases = results.filter((r) => r.score.scored);
  const totalHits = scoredCases.reduce((s, r) => s + r.score.hits, 0);
  const totalFields = scoredCases.reduce((s, r) => s + r.score.total, 0);
  const entityAccuracy = totalFields > 0 ? totalHits / totalFields : null;

  const seededCaught = results.filter((r) => r.stage2Seeded && !r.stage2Seeded.agrees).length;
  const seededCatchRate = results.length > 0 ? seededCaught / results.length : null;

  const falseAlarms = results.filter((r) => r.stage2Original && !r.stage2Original.agrees).length;
  const falseAlarmRate = results.length > 0 ? falseAlarms / results.length : null;

  const ttsCases = results.filter((r) => r.tts);
  const ttsAllWithinLimit = ttsCases.every((r) => r.tts.withinLimit);

  let gateStatus = "INCOMPLETE (add manifest.json ground truth to score accuracy)";
  if (entityAccuracy !== null && seededCatchRate !== null) {
    if (entityAccuracy >= 0.75 && seededCatchRate >= 0.9 && (falseAlarmRate ?? 0) < 0.2) {
      gateStatus = "GREEN — GO";
    } else if (entityAccuracy >= 0.6) {
      gateStatus = "YELLOW — ADJUST (tune glossary / test Sarvam Saaras ₹100 credit)";
    } else {
      gateStatus = "RED — PIVOT";
    }
  }

  const report = {
    generated_at: new Date().toISOString(),
    model: GEMINI_MODEL,
    tts_model: GEMINI_TTS_MODEL,
    total_cases: results.length,
    metrics: {
      entity_accuracy: entityAccuracy,
      seeded_error_catch_rate: seededCatchRate,
      verifier_false_alarm_rate: falseAlarmRate,
      tts_all_within_512kb: ttsAllWithinLimit,
    },
    gate1_status: gateStatus,
    results,
  };

  const jsonReportPath = path.join(OUTPUT_DIR, "gate1_report.json");
  fs.writeFileSync(jsonReportPath, JSON.stringify(report, null, 2));

  const pct = (v) => (v === null ? "N/A" : `${(v * 100).toFixed(1)}%`);
  const summaryMd = `# Saathi — Week 2 Gate 1 Benchmark Summary

- **Generated:** ${report.generated_at}
- **Models:** Extraction/Verifier = \`${GEMINI_MODEL}\` | TTS = \`${GEMINI_TTS_MODEL}\`
- **Gate 1 Status:** **${gateStatus}**

| Metric | Result | Gate 1 Green Target |
| --- | :---: | :---: |
| First-Pass Entity/Date Accuracy | **${pct(entityAccuracy)}** (${totalHits}/${totalFields}) | >= 75.0% |
| Stage-2 Seeded Error Catch Rate | **${pct(seededCatchRate)}** (${seededCaught}/${results.length}) | >= 90.0% |
| Stage-2 False-Alarm Rate | **${pct(falseAlarmRate)}** (${falseAlarms}/${results.length}) | < 20.0% |
| Gemini Flash TTS Mono OGG/OPUS (<=512 KB) | **${ttsCases.length ? (ttsAllWithinLimit ? "PASS" : "FAIL") : "SKIPPED"}** | 100% PASS |
`;

  const mdReportPath = path.join(OUTPUT_DIR, "gate1_summary.md");
  fs.writeFileSync(mdReportPath, summaryMd);

  console.log(`\n=== Gate 1 Result: ${gateStatus} ===`);
  console.log(`Entity Accuracy:        ${pct(entityAccuracy)}`);
  console.log(`Seeded Error Catch:     ${pct(seededCatchRate)}`);
  console.log(`Verifier False Alarms:  ${pct(falseAlarmRate)}`);
  console.log(`Saved reports to eval/output/gate1_report.json and eval/output/gate1_summary.md\n`);
}

runGate1().catch((err) => {
  console.error("\n[ERROR]", err.message || err);
  process.exit(1);
});
