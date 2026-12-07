import { timingSafeEqual } from "node:crypto";

export type TelegramWebhookAuthFailure = "configuration_missing" | "unauthorized";

/** Fail closed when the shared Telegram webhook secret is not configured. */
export function validateTelegramWebhookSecret(
  configuredSecret: string | null | undefined,
  receivedSecret: string | null | undefined,
): TelegramWebhookAuthFailure | null {
  const expected = configuredSecret?.trim();
  if (!expected) return "configuration_missing";

  const received = receivedSecret?.trim();
  if (!received) return "unauthorized";

  const expectedBytes = Buffer.from(expected, "utf8");
  const receivedBytes = Buffer.from(received, "utf8");
  if (expectedBytes.length !== receivedBytes.length) return "unauthorized";

  return timingSafeEqual(expectedBytes, receivedBytes) ? null : "unauthorized";
}

export function getTelegramWebhookAuthResponse(
  configuredSecret: string | null | undefined,
  receivedSecret: string | null | undefined,
) {
  const failure = validateTelegramWebhookSecret(configuredSecret, receivedSecret);
  if (failure === "configuration_missing") {
    return Response.json({ error: "El webhook de Telegram no está configurado." }, { status: 503 });
  }
  if (failure === "unauthorized") {
    return Response.json({ error: "Webhook no autorizado." }, { status: 401 });
  }
  return null;
}
