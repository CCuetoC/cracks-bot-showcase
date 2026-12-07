import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { academies } from "@/db/schema";
import { isAcademyAccessBlocked } from "@/lib/auth/academy-status";
import { getCurrentActor, type SessionActor } from "@/lib/auth/session";

export const ACTIVE_ACADEMY_COOKIE = "cracks_active_academy";

export type AcademyContext = {
  actor: SessionActor;
  academy: typeof academies.$inferSelect;
  membership: SessionActor["memberships"][number] | null;
};

export async function resolveAcademyContext(input?: {
  actor?: SessionActor | null;
  academyId?: string | null;
}) {
  const actor = input?.actor === undefined ? await getCurrentActor() : input.actor;
  if (!actor) return null;

  const cookieStore = await cookies();
  const requestedAcademyId = input?.academyId ?? cookieStore.get(ACTIVE_ACADEMY_COOKIE)?.value;
  const canSeeAllAcademies =
    actor.platformRole === "platform_owner" || actor.platformRole === "platform_admin";
  const membership = requestedAcademyId
    ? actor.memberships.find((item) => item.academyId === requestedAcademyId) ?? null
    : actor.memberships[0] ?? null;

  if (!membership && !canSeeAllAcademies) return null;

  const academyId = requestedAcademyId ?? membership?.academyId;
  if (!academyId) return null;

  const [academy] = await getDb()
    .select()
    .from(academies)
    .where(eq(academies.id, academyId))
    .limit(1);

  if (!academy || isAcademyAccessBlocked(academy.status)) return null;

  return { actor, academy, membership } satisfies AcademyContext;
}
