import { webhookCallback } from "grammy";
import { getTelegramBot } from "@/lib/telegram/bot";
import { getTelegramWebhookAuthResponse } from "@/lib/telegram/webhook-auth";

export const runtime = "nodejs";

export async function GET() {
  return Response.json({
    ok: true,
    endpoint: "telegram-webhook",
    message: "Usa POST desde Telegram para entregar actualizaciones al bot.",
  });
}

export async function POST(request: Request) {
  const authResponse = getTelegramWebhookAuthResponse(
    process.env.TELEGRAM_WEBHOOK_SECRET,
    request.headers.get("x-telegram-bot-api-secret-token"),
  );
  if (authResponse) return authResponse;

  try {
    const bot = getTelegramBot();
    return webhookCallback(bot, "std/http")(request);
  } catch {
    console.error("Telegram webhook is not configured");
    return Response.json(
      { error: "TELEGRAM_BOT_TOKEN no está configurado." },
      { status: 503 },
    );
  }
}
