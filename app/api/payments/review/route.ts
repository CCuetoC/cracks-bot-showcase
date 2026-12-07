import { z } from "zod";
import { reviewPayment } from "@/lib/payments/service";
import { requireAcademyAccess } from "@/lib/auth/session";
import { isValidPaymentAmount } from "@/lib/payments/amount";

export const runtime = "nodejs";

const reviewSchema = z.discriminatedUnion("action", [
  z.object({
    academyId: z.string().uuid(),
    receiptId: z.string().uuid(),
    action: z.literal("approve"),
    chargeId: z.string().uuid(),
    reviewedAmount: z.string().trim().refine(isValidPaymentAmount, "Ingresa un monto mayor que cero con hasta dos decimales."),
    reason: z.string().trim().max(500).nullable().optional(),
  }),
  z.object({
    academyId: z.string().uuid(),
    receiptId: z.string().uuid(),
    action: z.literal("reject"),
    chargeId: z.string().uuid().optional(),
    reason: z.string().trim().max(500).nullable().optional(),
  }),
]);

export async function PATCH(request: Request) {
  const parsed = reviewSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "La revisión del comprobante no es válida.", details: parsed.error.flatten() }, { status: 400 });
  }

  const access = await requireAcademyAccess(parsed.data.academyId, ["academy_owner", "academy_admin", "finance"]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  try {
    const result = await reviewPayment({
      ...parsed.data,
      reviewerUserId: access.actor.userId,
    });
    return Response.json({ ok: true, ...result });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    const messages: Record<string, { status: number; message: string }> = {
      PAYMENT_RECEIPT_NOT_FOUND: { status: 404, message: "Comprobante no encontrado." },
      PAYMENT_ALREADY_VERIFIED: { status: 409, message: "El comprobante ya está verificado." },
      PAYMENT_ALREADY_REJECTED: { status: 409, message: "El comprobante ya fue rechazado." },
      PAYMENT_NOT_REVIEWABLE: { status: 409, message: "El comprobante no está disponible para revisión." },
      PAYMENT_CHARGE_REQUIRED: { status: 400, message: "Selecciona el cargo al que se aplicará el pago." },
      PAYMENT_CHARGE_NOT_FOUND: { status: 404, message: "El cargo no pertenece al atleta o no existe." },
      PAYMENT_CHARGE_CLOSED: { status: 409, message: "El cargo ya está cerrado." },
      PAYMENT_AMOUNT_INVALID: { status: 400, message: "Ingresa un monto mayor que cero con hasta dos decimales." },
      PAYMENT_AMOUNT_EXCEEDS_BALANCE: { status: 409, message: "El monto supera el saldo pendiente del cargo." },
      PAYMENT_DUPLICATE_OPERATION: { status: 409, message: "El número de operación ya fue utilizado en esta academia." },
    };
    const mapped = messages[code];
    if (mapped) return Response.json({ error: mapped.message }, { status: mapped.status });
    console.error("Payment review failed", { academyId: parsed.data.academyId, receiptId: parsed.data.receiptId });
    return Response.json({ error: "No se pudo actualizar el comprobante." }, { status: 503 });
  }
}
