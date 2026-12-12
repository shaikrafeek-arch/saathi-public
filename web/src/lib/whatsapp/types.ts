export type SaathiLanguage =
  | "english"
  | "hindi_devanagari"
  | "hinglish"
  | "dakhini"
  | "telugu_script"
  | "tenglish";

export type WhatsAppMessageKind =
  | "text"
  | "image"
  | "document"
  | "audio"
  | "voice"
  | "video"
  | "sticker"
  | "unknown";

export type WhatsAppCloudMode = "shadow" | "live";

export interface MetaWebhookMessage {
  id?: string;
  from?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
  image?: { id?: string; mime_type?: string; sha256?: string; caption?: string };
  document?: {
    id?: string;
    mime_type?: string;
    sha256?: string;
    caption?: string;
    filename?: string;
  };
  audio?: { id?: string; mime_type?: string; sha256?: string; voice?: boolean };
  [key: string]: unknown;
}

export interface MetaWebhookContact {
  wa_id?: string;
  profile?: { name?: string };
}

export interface MetaWebhookValue {
  messaging_product?: string;
  metadata?: {
    display_phone_number?: string;
    phone_number_id?: string;
  };
  contacts?: MetaWebhookContact[];
  messages?: MetaWebhookMessage[];
  statuses?: Array<Record<string, unknown>>;
}

export interface MetaWebhookChange {
  field?: string;
  value?: MetaWebhookValue;
}

export interface MetaWebhookEntry {
  id?: string;
  changes?: MetaWebhookChange[];
}

export interface MetaWebhookPayload {
  object?: string;
  entry?: MetaWebhookEntry[];
}

export interface NormalizedInboundMessage {
  wamid: string;
  fromDigits: string;
  contactName: string;
  phoneNumberId: string;
  messageType: WhatsAppMessageKind;
  textBody: string;
  caption: string;
  combinedText: string;
  mediaId: string | null;
  mediaMimeType: string | null;
  mediaSha256: string | null;
  filename: string | null;
  contentFingerprint: string;
}

export interface FamilyMemberRecord {
  id: string;
  family_id: string;
  canonical_name: string;
  role: "admin" | "co_admin" | "care_circle" | "parent";
  phone_e164: string;
  preferred_language: string | null;
  opted_out: boolean;
  pause_until: string | null;
  phone_compromised: boolean;
}

export interface WhatsAppGateRpcResult {
  allowed: boolean;
  kill_switch_active?: boolean;
  phone_compromised?: boolean;
  duplicate?: boolean;
  family_not_found?: boolean;
}

export interface SubscriptionCommand {
  action: "opt_out" | "pause" | "resume";
  pauseDays?: number;
}

export interface ApprovalCommand {
  decision: "verified" | "rejected";
  approvalCode: number | null;
}

export interface SensitiveIdDetection {
  blocked: boolean;
  reasons: string[];
}

export interface WhatsAppOutboundMessage {
  to: string;
  body: string;
  phoneNumberId?: string;
}

export interface MetaSendResult {
  ok: boolean;
  skipped?: boolean;
  mode: WhatsAppCloudMode;
  status?: number;
  messageId?: string | null;
  error?: string;
}

export interface InboundProcessingOutcome {
  wamid: string;
  route:
    | "blocked_kill_switch"
    | "blocked_compromised"
    | "duplicate_wamid"
    | "unknown_sender"
    | "subscription_updated"
    | "caregiver_approval"
    | "blocked_id_or_otp"
    | "urgent_108"
    | "health_checkin"
    | "ai_brain_pending_m2";
  dispatchedCount: number;
}
