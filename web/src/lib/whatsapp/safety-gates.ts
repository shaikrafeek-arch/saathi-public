import type {
  ApprovalCommand,
  SaathiLanguage,
  SensitiveIdDetection,
  SubscriptionCommand,
} from "./types";

const ZERO_WIDTH_RE = /[\u200B-\u200D\uFEFF]/g;

/**
 * Normalizes Devanagari (U+0966..096F), Telugu (U+0C66..0C6F),
 * and fullwidth ASCII digits (U+FF10..FF19) to plain ASCII 0-9.
 */
export function normalizeIndicAndFullwidthDigits(raw: string): string {
  return String(raw || "")
    .replace(ZERO_WIDTH_RE, "")
    .replace(/[\u0966-\u096F]/g, (ch) => String(ch.charCodeAt(0) - 0x0966))
    .replace(/[\u0C66-\u0C6F]/g, (ch) => String(ch.charCodeAt(0) - 0x0c66))
    .replace(/[\uFF10-\uFF19]/g, (ch) => String(ch.charCodeAt(0) - 0xff10));
}

export function detectMessageLanguage(
  rawText: string,
  fallbackPreferred?: string | null
): SaathiLanguage {
  const s = String(rawText || "").trim();
  if (/[\u0C00-\u0C7F]/.test(s)) return "telugu_script";
  if (/[\u0900-\u097F]/.test(s)) return "hindi_devanagari";
  if (
    /\b(ela|unnav|baagoledu|bagoledu|chesanu|randi|vellali|kavali|ledu|avunu|nenu|meeru|manam|thappakunda|mariyu|ekkada|epudu|chala|baagundi|cheppandi|pampandi)\b/i.test(
      s
    )
  ) {
    return "tenglish";
  }
  if (
    /\b(kyon|kaisa|kaisi|kaiko|aayein|baigan|nakko|hau|chalta|karein|batayein|bhej|bhai|ammi|baba|tabiyat|dil|ghabra|chakkar|bukhar|dawai|goli|theek|samajh|achha|zaroor|ji|haan|nahi)\b/i.test(
      s
    )
  ) {
    const pref = String(fallbackPreferred || "").toLowerCase();
    return pref === "hinglish" ? "hinglish" : "dakhini";
  }
  const pref = String(fallbackPreferred || "").toLowerCase();
  if (
    pref === "english" ||
    pref === "hindi_devanagari" ||
    pref === "hinglish" ||
    pref === "dakhini" ||
    pref === "telugu_script" ||
    pref === "tenglish"
  ) {
    return pref;
  }
  return s ? "english" : "dakhini";
}

export function formatCaregiverList(
  allCaregiverNames: string[],
  excludeName: string | null | undefined,
  lang: SaathiLanguage
): string {
  const cleanExclude = String(excludeName || "").trim().toLowerCase();
  const deduped: string[] = [];
  for (const name of allCaregiverNames) {
    const clean = String(name || "").trim();
    if (!clean) continue;
    if (clean.toLowerCase() === cleanExclude) continue;
    if (!deduped.some((existing) => existing.toLowerCase() === clean.toLowerCase())) {
      deduped.push(clean);
    }
  }
  if (deduped.length === 0) return "your family caregivers";
  if (deduped.length === 1) return deduped[0];

  const conj =
    lang === "english"
      ? "and"
      : lang === "tenglish"
        ? "mariyu"
        : lang === "hindi_devanagari"
          ? "और"
          : lang === "telugu_script"
            ? "మరియు"
            : "aur";

  return `${deduped.slice(0, -1).join(", ")} ${conj} ${deduped[deduped.length - 1]}`;
}

export function detectSensitiveIdOrOtp(
  rawText: string,
  filename?: string | null
): SensitiveIdDetection {
  const combined = normalizeIndicAndFullwidthDigits(
    [rawText || "", filename || ""].filter(Boolean).join(" ")
  );
  const reasons: string[] = [];

  if (
    /(?:aadhaar|aadhar|uidai|pan\s*card|passport|voter\s*id|epic|driving\s*licen[cs]e|ifsc|bank\s*account|account\s*no|a\/c|cvv|atm\s*pin|debit\s*card|credit\s*card)/i.test(
      combined
    )
  ) {
    reasons.push("sensitive_id_keyword");
  }
  if (/\b\d{4}(?:[\s.\-_/]*)\d{4}(?:[\s.\-_/]*)\d{4}\b/.test(combined)) {
    reasons.push("aadhaar_12_digit");
  }
  if (/\b\d{4}(?:[\s.\-_/]*)\d{4}(?:[\s.\-_/]*)\d{4}(?:[\s.\-_/]*)\d{4}\b/.test(combined)) {
    reasons.push("card_16_digit");
  }
  if (/\b[A-Z]{5}\s*\d{4}\s*[A-Z]\b/i.test(combined)) {
    reasons.push("pan_format");
  }
  if (/\b[A-Z]{4}0[A-Z0-9]{6}\b/i.test(combined)) {
    reasons.push("ifsc_code");
  }
  if (/\b[A-Z]{3}\d{7}\b/i.test(combined)) {
    reasons.push("epic_voter_id");
  }
  if (/\b[A-Z]\d{7}\b/i.test(combined) && /passport/i.test(combined)) {
    reasons.push("passport_number");
  }
  if (
    /(?:account|a\/c|acct|ifsc|bank|saving|current)/i.test(combined) &&
    /\b\d{9,18}\b/.test(combined)
  ) {
    reasons.push("bank_account_digits");
  }
  if (
    /\b(?:otp|one\s*time\s*password|verification\s*code|passcode|pin)\b/i.test(combined) &&
    /\b\d{4,8}\b/.test(combined)
  ) {
    reasons.push("live_otp");
  }

  return {
    blocked: reasons.length > 0,
    reasons,
  };
}

export function formatIdPrivacyNotice(
  lang: SaathiLanguage,
  senderName: string,
  otherCaregiversText: string
): string {
  switch (lang) {
    case "english":
      return `🔒 *Privacy Notice (${senderName})*\n\nSaathi never reads or stores Aadhaar, PAN, Passport, bank details, or OTPs on chat. Please upload masked ID copies directly to the encrypted Mini-Vault or speak with ${otherCaregiversText}.`;
    case "hindi_devanagari":
      return `🔒 *गोपनीयता सूचना (${senderName})*\n\nSaathi चैट पर आधार, पैन, पासपोर्ट, बैंक विवरण या OTP न तो पढ़ता है और न ही सेव करता है। कृपया मास्क की हुई कॉपी सीधे Mini-Vault में अपलोड करें या ${otherCaregiversText} से बात करें।`;
    case "telugu_script":
      return `🔒 *గోప్యతా సూచన (${senderName})*\n\nSaathi చాట్‌లో ఆధార్, పాన్, పాస్‌పోర్ట్, బ్యాంక్ వివరాలు లేదా OTPలు చదవదు మరియు సేవ్ చేయదు. దయచేసి మాస్క్ చేసిన కాపీలను నేరుగా Mini-Vault లో అప్‌లోడ్ చేయండి లేదా ${otherCaregiversText} తో మాట్లాడండి.`;
    case "tenglish":
      return `🔒 *Privacy Notice (${senderName})*\n\nSaathi Aadhaar, PAN, Passport, bank details, leda OTPs chat lo read cheyyadu mariyu save cheyyadu. Masked copy ni Mini-Vault lo upload cheyyandi leda ${otherCaregiversText} tho matladandi.`;
    default:
      return `🔒 *Privacy Notice (${senderName})*\n\nSaathi Aadhaar, PAN, Passport, bank details ya OTP kabhi chat par read ya save nahi karta. Masked copy sirf Mini-Vault mein upload karein ya ${otherCaregiversText} se baat karein.`;
  }
}

const URGENT_108_PATTERNS: RegExp[] = [
  /\b(chest\s*pain|can'?t\s*breathe|difficulty\s*breathing|shortness\s*of\s*breath|heart\s*attack|stroke|unconscious|fainted|passed\s*out|severe\s*bleeding|call\s*108|108\s*emergency)\b/i,
  /\b(seene\s*mein\s*dard|saans\s*nahi|saans\s*lene\s*mein\s*dikkat|dil\s*ghabra\s*raha|tez\s*chakkar|gir\s*gay[aei]|behosh|zyada\s*khoon|bahut\s*khoon)\b/i,
  /\b(gunde\s*noppi|oopiri\s*aadadam\s*ledu|padipoyanu|spruha\s*thappindi|raktham\s*ekkuva|emergency\s*108)\b/i,
  /(सीने में दर्द|सांस नहीं|सांस लेने में|दिल घबरा|बेहोश|गिर गए|गिर गया|गिर गई|ज्यादा खून|तुरंत 108)/,
  /(గుండె నొప్పి|ఊపిరి ఆడడం లేదు|పడిపోయాను|స్పృహ తప్పింది|రక్తం ఎక్కువ|అత్యవసర 108)/,
];

export function detectUrgent108(rawText: string): boolean {
  const s = String(rawText || "").trim();
  if (!s) return false;
  return URGENT_108_PATTERNS.some((re) => re.test(s));
}

export function formatUrgent108Reply(
  lang: SaathiLanguage,
  senderName: string,
  caregiversText: string
): string {
  switch (lang) {
    case "english":
      return `🚨 *Urgent Help Needed (${senderName})*\n\nPlease call *108* immediately or contact a doctor right away. I have already sent an urgent alert to ${caregiversText}.`;
    case "hindi_devanagari":
      return `🚨 *आपातकालीन सूचना (${senderName})*\n\nकृपया तुरंत *108* पर कॉल करें या नज़दीकी डॉक्टर से संपर्क करें। मैंने ${caregiversText} को तुरंत अलर्ट भेज दिया है।`;
    case "telugu_script":
      return `🚨 *అత్యవసర సహాయం (${senderName})*\n\nదయచేసి వెంటనే *108* కు కాల్ చేయండి లేదా డాక్టర్‌ను సంప్రదించండి. నేను ${caregiversText} కు అత్యవసర అలర్ట్ పంపాను.`;
    case "tenglish":
      return `🚨 *Urgent Help (${senderName})*\n\nDayachesi ventane *108* ki call cheyyandi leda doctor ni contact cheyyandi. Nenu ${caregiversText} ki urgent alert pampanu.`;
    default:
      return `🚨 *Urgent Help (${senderName})*\n\nPlease turant *108* par call karein ya doctor ko dikhayein. Maine abhi ${caregiversText} ko urgent alert bhej diya hai — woh aapko turant call kar rahe hain.`;
  }
}

const HEALTH_CHECKIN_PATTERNS: RegExp[] = [
  /\b(not\s*feeling\s*well|feeling\s*unwell|fever|high\s*temp|headache|body\s*pain|weakness|dizzy|nausea|vomiting|cough|cold|sore\s*throat)\b/i,
  /\b(tabiyat\s*theek\s*nahi|tabiyat\s*kharab|bukhar|sir\s*dard|badan\s*dard|kamzori|chakkar\s*aa\s*raha|ult[iy]|khansi|jukam)\b/i,
  /\b(baagoledu|bagoledu|jwaram|thala\s*noppi|neerasam|daggu|jalubu)\b/i,
  /(तबीयत ठीक नहीं|बुखार|सिर दर्द|कमजोरी|खांसी|जुकाम)/,
  /(బాగోలేదు|జ్వరం|తలనొప్పి|నీరసం|దగ్గు)/,
];

// Exclude purely logistical/appointment phrases unless active symptoms are mentioned
const PURE_LOGISTIC_HEALTH_EXCLUDE =
  /\b(upload|slip|prescription|scan\s*report|usg|appointment\s*date|reschedule|cancel\s*appointment|shift\s*doctor)\b/i;

export function detectHealthCheckIn(rawText: string): boolean {
  const s = String(rawText || "").trim();
  if (!s) return false;
  if (detectUrgent108(s)) return false;
  if (PURE_LOGISTIC_HEALTH_EXCLUDE.test(s)) return false;
  return HEALTH_CHECKIN_PATTERNS.some((re) => re.test(s));
}

export function formatHealthCheckInReply(lang: SaathiLanguage, senderName: string): string {
  switch (lang) {
    case "english":
      return `💛 Take rest, ${senderName}. Please drink warm water and sit comfortably. I have let the family know so they can check in with you shortly.`;
    case "hindi_devanagari":
      return `💛 आराम करें, ${senderName} जी। गुनगुना पानी पिएँ और आराम से बैठें। मैंने परिवार को बता दिया है, वे थोड़ी देर में आपसे बात करेंगे।`;
    case "telugu_script":
      return `💛 విశ్రాంతి తీసుకోండి, ${senderName} గారు। గోరువెచ్చని నీళ్లు తాగండి. కుటుంబానికి తెలియజేశాను, వారు త్వరలో మీతో మాట్లాడుతారు.`;
    case "tenglish":
      return `💛 Rest teesukondi, ${senderName}. Goruvecchani (warm) water taagi aaram ga undandi. Family ki cheppanu, vallu thondarlo call chestaru.`;
    default:
      return `💛 Aaram karein, ${senderName}. Gunguna paani peekar araam se baithiye — maine family ko bata diya hai, woh abhi haal poochne call karenge.`;
  }
}

export function detectSubscriptionCommand(rawText: string): SubscriptionCommand | null {
  const s = String(rawText || "").trim();
  if (!s) return null;
  if (/^(stop|unsubscribe|opt\s*out|band\s*karo|ruko)$/i.test(s)) {
    return { action: "opt_out" };
  }
  const pauseMatch = s.match(/^(?:pause|snooze)(?:\s+(\d{1,2})\s*(?:d|day|days)?)?$/i);
  if (pauseMatch) {
    const days = pauseMatch[1] ? Math.min(30, Math.max(1, Number(pauseMatch[1]))) : 7;
    return { action: "pause", pauseDays: days };
  }
  if (/^(resume|start|shuru|chalu\s*karo|restart)$/i.test(s)) {
    return { action: "resume" };
  }
  return null;
}

export function formatSubscriptionReply(
  lang: SaathiLanguage,
  cmd: SubscriptionCommand
): string {
  if (cmd.action === "opt_out") {
    return lang === "english"
      ? "Reminders paused and you are opted out of automated alerts. Send RESUME anytime to re-enable."
      : "Saathi ke alerts ab band kar diye gaye hain. Jab chahein RESUME bhej kar phir shuru kar sakte hain.";
  }
  if (cmd.action === "pause") {
    const days = cmd.pauseDays ?? 7;
    return lang === "english"
      ? `Reminders paused for ${days} days. Send RESUME anytime if you want updates sooner.`
      : `Reminders ${days} din ke liye pause kar diye gaye hain. Pehle chalu karne ke liye RESUME bhejein.`;
  }
  return lang === "english"
    ? "Welcome back! Saathi family updates and reminders are active again."
    : "Wapas swagat hai! Saathi ke family updates aur reminders phir se shuru ho gaye hain.";
}

export function parseApprovalCommand(rawText: string): ApprovalCommand | null {
  const s = String(rawText || "").trim();
  const match = s.match(
    /^(approve|verify|share|confirm|reject|cancel)(?:\s+#?(\d+))?$/i
  );
  if (!match) return null;
  const verb = match[1].toLowerCase();
  const decision = verb === "reject" || verb === "cancel" ? "rejected" : "verified";
  const approvalCode = match[2] ? Number(match[2]) : null;
  return { decision, approvalCode };
}
