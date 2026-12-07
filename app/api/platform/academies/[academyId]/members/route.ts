import { z } from "zod";
import { getPlatformAcademyMembers } from "@/lib/platform/queries";
import { requirePlatformAccess } from "@/lib/auth/session";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ academyId: string }> }) {
  const access = await requirePlatformAccess();
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const { academyId } = await params;
  if (!z.string().uuid().safeParse(academyId).success) return Response.json({ error: "academyId no es válido." }, { status: 400 });
  try {
    return Response.json({ ok: true, members: await getPlatformAcademyMembers(academyId) });
  } catch {
    console.error("Platform member listing failed", { academyId });
    return Response.json({ error: "No se pudieron cargar los miembros." }, { status: 503 });
  }
}
