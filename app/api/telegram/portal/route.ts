import { ensureTelegramUser, getTelegramPortalSnapshot } from "@/lib/telegram/flow";
import { validateTelegramWebAppInitData } from "@/lib/telegram/web-app";
import { getRequestRateLimitKey, rateLimit } from "@/lib/security/rate-limit";
import { z } from "zod";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const limit = rateLimit({
    key: getRequestRateLimitKey(request, "telegram-portal"),
    limit: 30,
    windowMs: 10 * 60 * 1000,
  });
  if (!limit.allowed) {
    return Response.json(
      { error: "Has enviado demasiadas solicitudes. Intenta nuevamente en unos minutos." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = z.object({
    initData: z.string().optional(),
    academyId: z.string().uuid().optional(),
    athleteId: z.string().uuid().optional(),
  }).safeParse(body);
  if (!parsed.success) return Response.json({ error: "La solicitud del portal no es válida." }, { status: 400 });
  const initData =
    parsed.data.initData
      ? parsed.data.initData
      : request.headers.get("x-telegram-init-data") ?? "";

  try {
    const telegramUser = validateTelegramWebAppInitData(initData, { maxAgeSeconds: 15 * 60 });
    const fullName =
      [telegramUser.first_name, telegramUser.last_name].filter(Boolean).join(" ") ||
      telegramUser.username ||
      "Usuario de Telegram";
    await ensureTelegramUser({
      telegramUserId: String(telegramUser.id),
      fullName,
    });

    const snapshot = await getTelegramPortalSnapshot(String(telegramUser.id));
    if (parsed.data.academyId) {
      const academy = snapshot.academies.find((item) => item.academyId === parsed.data.academyId);
      if (!academy) return Response.json({ error: "No tienes acceso a esa academia." }, { status: 403 });
      if (parsed.data.athleteId) {
        const allowed = [...academy.children, ...(academy.self ? [academy.self] : [])].some((item) => item.athleteId === parsed.data.athleteId);
        if (!allowed) return Response.json({ error: "Ese atleta no está vinculado a tu cuenta." }, { status: 403 });
      }
    }

    return Response.json({
      ok: true,
      snapshot,
      selectedAcademyId: parsed.data.academyId ?? null,
      selectedAthleteId: parsed.data.athleteId ?? null,
    });
  } catch (error) {
    console.error("Telegram portal authentication failed", error);
    return Response.json(
      { error: "No se pudo validar la sesión de Telegram." },
      { status: 401 },
    );
  }
}
