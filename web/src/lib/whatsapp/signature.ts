import crypto from "crypto";
import type {
  MetaWebhookPayload,
  NormalizedInboundMessage,
  WhatsAppMessageKind,
} from "./types";

function sha256TimingSafeEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Verifies Meta WhatsApp Cloud API GET webhook subscription challenge.
 * Fails closed when verifyToken is unconfigured or tokens mismatch.
 */
export function verifyMetaChallenge(
  searchParams: URLSearchParams,
  expectedVerifyToken: string | undefined
): { ok: true; challenge: string } | { ok: false; status: 400 | 403 | 503; error: string } {
  const expected = String(expectedVerifyToken || "").trim();
  if (!expected) {
    return {
      ok: false,
      status: 503,
      error: "Webhook verification is not configured",
    };
  }

  const mode = searchParams.get("hub.mode")?.trim() ?? "";
  const token = searchParams.get("hub.verify_token")?.trim() ?? "";
  const challenge = searchParams.get("hub.challenge") ?? "";

  if (mode !== "subscribe" || !challenge) {
    return {
      ok: false,
      status: 400,
      error: "Invalid Meta challenge parameters",
    };
  }

  if (!token || !sha256TimingSafeEqual(token, expected)) {
    return {
      ok: false,
      status: 403,
      error: "Invalid verify token",
    };
  }

  return { ok: true, challenge };
}

/**
 * Verifies Meta X-Hub-Signature-256 HMAC-SHA256 signature against the exact raw body.
 */
export function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  appSecret: string | undefined
): { ok: true } | { ok: false; status: 401 | 503; error: string } {
  const secret = String(appSecret || "").trim();
  if (!secret) {
    return {
      ok: false,
      status: 503,
      error: "Webhook signature verification is not configured",
    };
  }

  const header = String(signatureHeader || "").trim();
  if (!header.startsWith("sha256=")) {
    return {
      ok: false,
      status: 401,
      error: "Missing or malformed webhook signature",
    };
  }

  const providedHex = header.slice("sha256=".length).toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(providedHex)) {
    return {
      ok: false,
      status: 401,
      error: "Malformed webhook signature digest",
    };
  }

  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex");

  const providedBuf = Buffer.from(providedHex, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return {
      ok: false,
      status: 401,
      error: "Invalid webhook signature",
    };
  }

  return { ok: true };
}

function normalizeMessageKind(rawType: string | undefined): WhatsAppMessageKind {
  switch (String(rawType || "").toLowerCase()) {
    case "text":
      return "text";
    case "image":
      return "image";
    case "document":
      return "document";
    case "audio":
      return "audio";
    case "voice":
      return "voice";
    case "video":
      return "video";
    case "sticker":
      return "sticker";
    default:
      return "unknown";
  }
}

export function normalizePhoneDigits(raw: string | null | undefined): string {
  return String(raw || "").replace(/[^0-9]/g, "");
}

/**
 * Expands every message across all entry[].changes[].value.messages[] items.
 * Delivery status webhooks return an empty array cleanly.
 */
export function expandMetaWebhookMessages(
  payload: MetaWebhookPayload | null | undefined,
  defaultPhoneNumberId = ""
): NormalizedInboundMessage[] {
  const out: NormalizedInboundMessage[] = [];
  const entries = Array.isArray(payload?.entry) ? payload.entry : [];

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const value = change?.value;
      const messages = Array.isArray(value?.messages) ? value.messages : [];
      if (messages.length === 0) continue;

      const contacts = Array.isArray(value?.contacts) ? value.contacts : [];
      const phoneNumberId = String(
        value?.metadata?.phone_number_id || defaultPhoneNumberId || ""
      ).trim();

      for (let i = 0; i < messages.length; i += 1) {
        const msg = messages[i];
        const wamid = String(msg?.id || "").trim();
        const fromDigits = normalizePhoneDigits(msg?.from);
        if (!wamid || !fromDigits) continue;

        const matchingContact =
          contacts.find((c) => normalizePhoneDigits(c?.wa_id) === fromDigits) ||
          contacts[i] ||
          contacts[0];

        const messageType = normalizeMessageKind(msg.type);
        const textBody =
          messageType === "text" ? String(msg.text?.body || "").trim() : "";
        const caption = String(
          msg.image?.caption || msg.document?.caption || ""
        ).trim();
        const combinedText = [textBody, caption].filter(Boolean).join(" ").trim();

        const mediaObj =
          messageType === "image"
            ? msg.image
            : messageType === "document"
              ? msg.document
              : messageType === "audio" || messageType === "voice"
                ? msg.audio
                : undefined;

        const mediaId = mediaObj?.id ? String(mediaObj.id).trim() : null;
        const mediaMimeType = mediaObj?.mime_type
          ? String(mediaObj.mime_type).split(";")[0].trim()
          : null;
        const mediaSha256 = mediaObj?.sha256
          ? String(mediaObj.sha256).trim()
          : null;
        const filename = msg.document?.filename
          ? String(msg.document.filename).trim()
          : null;

        const mediaSeed = mediaSha256 || mediaId || "";
        const contentFingerprint = crypto
          .createHash("sha256")
          .update(
            [fromDigits, messageType, combinedText.toLowerCase(), mediaSeed].join(
              "|"
            )
          )
          .digest("hex")
          .slice(0, 24);

        out.push({
          wamid,
          fromDigits,
          contactName: String(matchingContact?.profile?.name || "Family Member").trim(),
          phoneNumberId,
          messageType,
          textBody,
          caption,
          combinedText,
          mediaId,
          mediaMimeType,
          mediaSha256,
          filename,
          contentFingerprint,
        });
      }
    }
  }

  return out;
}
