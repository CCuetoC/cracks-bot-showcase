import { z } from "zod";
import { getPlatformAudit } from "@/lib/platform/queries";
import { requirePlatformAccess } from "@/lib/auth/session";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const access = await requirePlatformAccess();
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const rawLimit = Number(new URL(request.url).searchParams.get("limit") ?? 30);
  const limit = z.number().int().min(1).max(100).safeParse(rawLimit).success ? rawLimit : 30;
  try {
    return Response.json({ ok: true, audit: await getPlatformAudit(limit) });
  } catch {
    console.error("Platform audit listing failed");
    return Response.json({ error: "No se pudo cargar la auditoría." }, { status: 503 });
  }
}
