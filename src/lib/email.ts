const RESEND_ENDPOINT = "https://api.resend.com/emails";

export const EMAIL_NOT_CONFIGURED_ERROR =
  "電郵服務尚未設定（缺少 RESEND_API_KEY 或 EMAIL_FROM），暫時無法發送電郵，請聯絡店舖。";
export const EMAIL_SEND_FAILED_ERROR = "電郵發送失敗，請稍後再試。";

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

export type SendEmailResult =
  | { ok: true; id: string | null }
  | { ok: false; error: string; status: number; code: "EMAIL_NOT_CONFIGURED" | "EMAIL_SEND_FAILED" };

/** Anything that can deliver a message. Route handlers use Resend; tests pass a fake. */
export type EmailSender = (message: EmailMessage) => Promise<SendEmailResult>;

export type EmailEnv = {
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  [key: string]: string | undefined;
};

export type EmailConfig =
  | { ok: true; apiKey: string; from: string }
  | { ok: false; error: string };

/** Each shop sets its own verified sender in EMAIL_FROM; no domain is assumed here. */
export function emailConfig(env: EmailEnv | NodeJS.ProcessEnv = process.env): EmailConfig {
  const apiKey = env.RESEND_API_KEY?.trim() ?? "";
  const from = env.EMAIL_FROM?.trim() ?? "";
  if (!apiKey || !from) return { ok: false, error: EMAIL_NOT_CONFIGURED_ERROR };
  return { ok: true, apiKey, from };
}

export function createResendSender(
  env: EmailEnv | NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): EmailSender {
  return async (message) => {
    const config = emailConfig(env);
    if (!config.ok) {
      return { ok: false, error: config.error, status: 503, code: "EMAIL_NOT_CONFIGURED" };
    }
    try {
      const res = await fetchImpl(RESEND_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: config.from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: message.html,
        }),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        console.error("Resend rejected email:", res.status, detail.slice(0, 500));
        return { ok: false, error: EMAIL_SEND_FAILED_ERROR, status: 502, code: "EMAIL_SEND_FAILED" };
      }
      const data = (await res.json().catch(() => null)) as { id?: unknown } | null;
      return { ok: true, id: typeof data?.id === "string" ? data.id : null };
    } catch (error) {
      console.error("Resend request failed:", error instanceof Error ? error.message : error);
      return { ok: false, error: EMAIL_SEND_FAILED_ERROR, status: 502, code: "EMAIL_SEND_FAILED" };
    }
  };
}
