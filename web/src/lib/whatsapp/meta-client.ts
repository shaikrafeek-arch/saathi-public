import type { MetaSendResult, WhatsAppCloudMode } from "./types";

const DEFAULT_GRAPH_VERSION = "v21.0";
const MAX_MEDIA_BYTES = 10 * 1024 * 1024;

export interface MetaWhatsAppClientOptions {
  accessToken?: string;
  defaultPhoneNumberId?: string;
  mode?: WhatsAppCloudMode;
  graphVersion?: string;
  fetchImpl?: typeof fetch;
  onDispatchLog?: (entry: { kind: "text" | "template"; toDigits: string; mode: WhatsAppCloudMode }) => void;
}

export interface MetaWhatsAppClient {
  mode: WhatsAppCloudMode;
  sendText(params: {
    to: string;
    body: string;
    phoneNumberId?: string;
  }): Promise<MetaSendResult>;
  sendTemplate(params: {
    to: string;
    templateName: string;
    languageCode?: string;
    bodyParams?: string[];
    phoneNumberId?: string;
  }): Promise<MetaSendResult>;
  downloadMedia(
    mediaId: string
  ): Promise<{ ok: true; mimeType: string; bytes: Uint8Array } | { ok: false; error: string }>;
}

export function resolveWhatsAppCloudMode(rawMode?: string): WhatsAppCloudMode {
  return String(rawMode ?? process.env.SAATHI_WHATSAPP_CLOUD_MODE ?? "shadow")
    .trim()
    .toLowerCase() === "live"
    ? "live"
    : "shadow";
}

function normalizeRecipientDigits(to: string): string {
  return String(to || "").replace(/[^0-9]/g, "");
}

function resolveGraphFetch(fetchImpl?: typeof fetch): typeof fetch {
  if (fetchImpl) return fetchImpl;
  return fetch;
}

export function createMetaWhatsAppClient(
  options: MetaWhatsAppClientOptions = {}
): MetaWhatsAppClient {
  const mode = options.mode ?? resolveWhatsAppCloudMode();
  const accessToken = String(
    options.accessToken ?? process.env.META_WHATSAPP_ACCESS_TOKEN ?? ""
  ).trim();
  const defaultPhoneNumberId = String(
    options.defaultPhoneNumberId ?? process.env.META_PHONE_NUMBER_ID ?? ""
  ).trim();
  const graphVersion = options.graphVersion || DEFAULT_GRAPH_VERSION;
  const doFetch = resolveGraphFetch(options.fetchImpl);

  async function postGraphMessage(
    kind: "text" | "template",
    to: string,
    payload: Record<string, unknown>,
    phoneNumberId?: string
  ): Promise<MetaSendResult> {
    const toDigits = normalizeRecipientDigits(to);
    const pnId = String(phoneNumberId || defaultPhoneNumberId || "").trim();

    if (!toDigits) {
      return { ok: false, mode, error: "Invalid recipient phone number" };
    }

    if (mode === "shadow") {
      options.onDispatchLog?.({ kind, toDigits: toDigits.slice(-4), mode });
      return { ok: true, skipped: true, mode };
    }

    if (!accessToken || !pnId) {
      return {
        ok: false,
        mode,
        error: "META_WHATSAPP_ACCESS_TOKEN or META_PHONE_NUMBER_ID is missing",
      };
    }

    const endpoint = `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(pnId)}/messages`;

    try {
      const res = await doFetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: toDigits,
          ...payload,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string }>;
        error?: { message?: string };
      };

      if (!res.ok) {
        return {
          ok: false,
          mode,
          status: res.status,
          error: data.error?.message || `Meta Graph API HTTP ${res.status}`,
        };
      }

      return {
        ok: true,
        mode,
        status: res.status,
        messageId: data.messages?.[0]?.id ?? null,
      };
    } catch (err) {
      return {
        ok: false,
        mode,
        error: err instanceof Error ? err.message : "Network error sending Meta message",
      };
    }
  }

  return {
    mode,

    async sendText({ to, body, phoneNumberId }) {
      const safeBody = String(body || "").slice(0, 4096);
      return postGraphMessage(
        "text",
        to,
        {
          type: "text",
          text: {
            preview_url: false,
            body: safeBody,
          },
        },
        phoneNumberId
      );
    },

    async sendTemplate({
      to,
      templateName,
      languageCode = "en",
      bodyParams = [],
      phoneNumberId,
    }) {
      const components =
        bodyParams.length > 0
          ? [
              {
                type: "body",
                parameters: bodyParams.map((text) => ({
                  type: "text",
                  text: String(text).slice(0, 1024),
                })),
              },
            ]
          : [];

      return postGraphMessage(
        "template",
        to,
        {
          type: "template",
          template: {
            name: templateName,
            language: { code: languageCode },
            ...(components.length > 0 ? { components } : {}),
          },
        },
        phoneNumberId
      );
    },

    async downloadMedia(mediaId: string) {
      if (!accessToken) {
        return { ok: false, error: "META_WHATSAPP_ACCESS_TOKEN is missing" };
      }
      const cleanId = String(mediaId || "").trim();
      if (!/^[A-Za-z0-9_-]{4,128}$/.test(cleanId)) {
        return { ok: false, error: "Invalid media ID format" };
      }

      try {
        const metaRes = await doFetch(
          `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(cleanId)}`,
          {
            method: "GET",
            headers: { Authorization: `Bearer ${accessToken}` },
          }
        );
        if (!metaRes.ok) {
          return { ok: false, error: `Meta media lookup failed (${metaRes.status})` };
        }
        const metaJson = (await metaRes.json()) as {
          url?: string;
          mime_type?: string;
          file_size?: number;
        };
        if (!metaJson.url) {
          return { ok: false, error: "Meta media URL missing in lookup response" };
        }
        if (typeof metaJson.file_size === "number" && metaJson.file_size > MAX_MEDIA_BYTES) {
          return { ok: false, error: "Media file exceeds 10 MB safety limit" };
        }

        const binRes = await doFetch(metaJson.url, {
          method: "GET",
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!binRes.ok) {
          return { ok: false, error: `Meta media download failed (${binRes.status})` };
        }
        const buf = new Uint8Array(await binRes.arrayBuffer());
        if (buf.byteLength > MAX_MEDIA_BYTES) {
          return { ok: false, error: "Downloaded media exceeds 10 MB safety limit" };
        }

        return {
          ok: true,
          mimeType: String(metaJson.mime_type || "application/octet-stream").split(";")[0].trim(),
          bytes: buf,
        };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : "Media download error",
        };
      }
    },
  };
}
