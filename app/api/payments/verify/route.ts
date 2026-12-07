import { createHash } from "node:crypto";
import { z } from "zod";
import { ensureTelegramUser, getTelegramAuthorizedAthletes, getTelegramPaymentAthletes } from "@/lib/telegram/flow";
import { validateTelegramWebAppInitData } from "@/lib/telegram/web-app";
import { isDemoMode } from "@/lib/config/env";
import { submitPayment } from "@/lib/payments/service";
import { getRequestRateLimitKey, rateLimit } from "@/lib/security/rate-limit";
import { claimReplay } from "@/lib/security/replay";
import { isObjectStorageConfigured } from "@/lib/storage/neon-object-storage";
import { validatePaymentImage } from "@/lib/payments/validation";

export const runtime = "nodejs";

const periodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const uuidSchema = z.string().uuid();

function responseForRateLimit(retryAfterSeconds: number) {
  return Response.json(
    { error: "Has enviado demasiadas solicitudes. Intenta nuevamente en unos minutos." },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } },
  );
}

export async function POST(request: Request) {
  const limit = rateLimit({
    key: getRequestRateLimitKey(request, "payment-upload"),
    limit: 5,
    windowMs: 10 * 60 * 1000,
  });
  if (!limit.allowed) return responseForRateLimit(limit.retryAfterSeconds);

  const form = await request.formData().catch(() => null);
  if (!form) return Response.json({ error: "La solicitud no es válida." }, { status: 400 });

  const image = form.get("image");
  const declaredAmount = Number(form.get("declaredAmount"));
  const paymentMethod = form.get("paymentMethod");
  const academyId = form.get("academyId");
  const athleteId = form.get("athleteId");
  const billingPeriod = form.get("billingPeriod");
  const initData = String(form.get("telegramInitData") ?? request.headers.get("x-telegram-init-data") ?? "");

  if (!(image instanceof File) || image.size === 0 || image.size > 5 * 1024 * 1024) {
    return Response.json({ error: "El comprobante debe ser una imagen de máximo 5 MB." }, { status: 400 });
  }
  if (!Number.isFinite(declaredAmount) || declaredAmount <= 0 || declaredAmount > 100000) {
    return Response.json({ error: "El monto declarado no es válido." }, { status: 400 });
  }
  if (paymentMethod !== "yape" && paymentMethod !== "plin") {
    return Response.json({ error: "El medio de pago no es válido." }, { status: 400 });
  }
  if (typeof academyId !== "string" || !uuidSchema.safeParse(academyId).success || typeof athleteId !== "string" || !uuidSchema.safeParse(athleteId).success) {
    return Response.json({ error: "Debes seleccionar una academia y un atleta válidos." }, { status: 400 });
  }
  if (typeof billingPeriod !== "string" || !periodSchema.safeParse(billingPeriod).success) {
    return Response.json({ error: "El periodo de pago no es válido." }, { status: 400 });
  }

  let uploadedByUserId: string | null = null;
  let telegramUserId: string | null = null;
  let guardianProfileId: string | null = null;

  try {
    if (!isDemoMode() || initData) {
      const telegramUser = validateTelegramWebAppInitData(initData, { maxAgeSeconds: 10 * 60 });
      const fullName = [telegramUser.first_name, telegramUser.last_name].filter(Boolean).join(" ") || telegramUser.username || "Usuario de Telegram";
      const user = await ensureTelegramUser({
        telegramUserId: String(telegramUser.id),
        fullName,
      });
      const allowedAthletes = await getTelegramAuthorizedAthletes(String(telegramUser.id), academyId);
      const target = allowedAthletes.find((item) => item.athleteId === athleteId);
      if (!target) return Response.json({ error: "Ese atleta no está vinculado a tu cuenta." }, { status: 403 });
      const payableAthlete = (await getTelegramPaymentAthletes(String(telegramUser.id), academyId)).find((item) => item.athleteId === athleteId);
      const openCharge = payableAthlete?.outstandingCharges.find((charge) => charge.billingPeriod === billingPeriod);
      if (!openCharge) return Response.json({ error: "No hay saldo pendiente para ese periodo." }, { status: 409 });
      if (Math.round(declaredAmount * 100) > Math.round(openCharge.balance * 100)) {
        return Response.json({ error: "El monto no puede superar el saldo pendiente del periodo seleccionado." }, { status: 409 });
      }
      uploadedByUserId = user.id;
      telegramUserId = String(telegramUser.id);
      guardianProfileId = target.guardianProfileId;
    }

    if (!isObjectStorageConfigured()) {
      return Response.json({ error: "El almacenamiento seguro de comprobantes todavía no está configurado." }, { status: 503 });
    }
    const bytes = Buffer.from(await image.arrayBuffer());
    let validatedImage: ReturnType<typeof validatePaymentImage>;
    try {
      validatedImage = validatePaymentImage({ bytes, mimeType: image.type });
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      return Response.json(
        { error: code === "PAYMENT_IMAGE_SIZE_INVALID" ? "El comprobante debe ser una imagen de máximo 5 MB." : "Solo se aceptan imágenes JPG, PNG o WEBP." },
        { status: 400 },
      );
    }
    const replayKey = createHash("sha256")
      .update(initData || getRequestRateLimitKey(request, "demo-payment"))
      .update(bytes)
      .digest("hex");
    if (!claimReplay(replayKey)) {
      return Response.json({ error: "Este comprobante ya está siendo procesado." }, { status: 409 });
    }

    const result = await submitPayment({
      academyId,
      athleteId,
      guardianProfileId,
      billingPeriod,
      declaredAmount,
      method: paymentMethod,
      bytes,
      mimeType: validatedImage.mimeType,
      originalFilename: image.name || "voucher",
      uploadedByUserId,
      telegramUserId,
      source: "portal",
    });

    return Response.json({
      ok: true,
      persisted: true,
      ...result,
      nextStep: result.autoApplied
        ? "Comprobante validado y aplicado a tu estado de cuenta."
        : result.status === "pending_review"
          ? "Comprobante recibido; la validación automática no estuvo disponible y la academia lo revisará."
          : "Comprobante recibido; la academia lo revisará antes de aplicarlo.",
    }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "PAYMENT_ACCESS_REVOKED") {
      return Response.json({ error: "Tu acceso o vínculo familiar ya no está activo. No se guardó el comprobante." }, { status: 403 });
    }
    if (error instanceof Error && error.message === "PAYMENT_CHARGE_NOT_OPEN") {
      return Response.json({ error: "No hay saldo pendiente para ese periodo. Actualiza tu estado de cuenta." }, { status: 409 });
    }
    if (error instanceof Error && error.message === "PAYMENT_AMOUNT_EXCEEDS_BALANCE") {
      return Response.json({ error: "El monto no puede superar el saldo pendiente del periodo seleccionado." }, { status: 409 });
    }
    if (error instanceof Error && error.message === "ACADEMY_NOT_OPERATIONAL") {
      return Response.json({ error: "Esta academia está suspendida o archivada." }, { status: 403 });
    }
    if (error instanceof Error && error.message === "PAYMENT_STORAGE_NOT_CONFIGURED") {
      return Response.json({ error: "El almacenamiento seguro de comprobantes todavía no está configurado." }, { status: 503 });
    }
    if (error instanceof Error && (error.message === "PAYMENT_IMAGE_TYPE_INVALID" || error.message === "PAYMENT_IMAGE_SIZE_INVALID")) {
      return Response.json({ error: "El comprobante debe ser una imagen JPG, PNG o WEBP de máximo 5 MB." }, { status: 400 });
    }
    console.error("Payment upload failed", { academyId, source: "portal" });
    return Response.json({ error: "No se pudo guardar el comprobante. Intenta nuevamente." }, { status: 503 });
  }
}
