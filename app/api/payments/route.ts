import { and, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { billingCharges } from "@/db/schema";
import { getAcademyPaymentSummary, getPaymentQueue } from "@/lib/academy/queries";
import { requireAcademyAccess } from "@/lib/auth/session";
import { resolveAcademyContext } from "@/lib/auth/tenant";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const requested = new URL(request.url).searchParams.get("academyId");
  const context = requested ? null : await resolveAcademyContext();
  const academyId = requested ?? context?.academy.id;
  if (!academyId || !z.string().uuid().safeParse(academyId).success) {
    return Response.json({ error: "academyId debe ser un UUID válido." }, { status: 400 });
  }

  const access = await requireAcademyAccess(academyId, ["academy_owner", "academy_admin", "finance", "viewer"]);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  try {
    const [payments, summary] = await Promise.all([
      getPaymentQueue(academyId),
      getAcademyPaymentSummary(academyId),
    ]);
    const athleteIds = [...new Set(payments.map((payment) => payment.athleteId).filter(Boolean))];
    const charges = athleteIds.length === 0
      ? []
      : await getDb()
          .select({
            id: billingCharges.id,
            athleteId: billingCharges.athleteId,
            billingPeriod: billingCharges.billingPeriod,
            amount: billingCharges.amount,
            paidAmount: billingCharges.paidAmount,
            status: billingCharges.status,
          })
          .from(billingCharges)
          .where(and(
            eq(billingCharges.academyId, academyId),
            inArray(billingCharges.athleteId, athleteIds),
            ne(billingCharges.status, "paid"),
            ne(billingCharges.status, "waived"),
            ne(billingCharges.status, "cancelled"),
          ));

    return Response.json({ ok: true, payments, summary, charges });
  } catch {
    console.error("Payment queue listing failed", { academyId });
    return Response.json({ error: "No se pudo cargar la cola de comprobantes." }, { status: 503 });
  }
}
