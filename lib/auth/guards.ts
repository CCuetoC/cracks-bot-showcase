import { redirect } from "next/navigation";
import { isDemoMode } from "@/lib/config/env";
import {
  getCurrentActor,
  hasNeonAuthSession,
  hasPlatformRole,
  isStaffRole,
} from "@/lib/auth/session";

function loginPath(nextPath: string) {
  return "/login?next=" + encodeURIComponent(nextPath);
}

export async function requireAcademyPageAccess(nextPath = "/") {
  const actor = await getCurrentActor();

  if (isDemoMode()) {
    return actor;
  }

  if (!actor) {
    redirect((await hasNeonAuthSession()) ? "/forbidden" : loginPath(nextPath));
  }

  const hasStaffAccess =
    hasPlatformRole(actor) || actor.memberships.some((membership) => isStaffRole(membership.role));

  if (!hasStaffAccess) {
    redirect("/forbidden");
  }

  return actor;
}

export async function requirePlatformPageAccess(nextPath = "/platform") {
  const actor = await getCurrentActor();

  if (isDemoMode()) {
    return actor;
  }

  if (!actor) {
    redirect((await hasNeonAuthSession()) ? "/forbidden" : loginPath(nextPath));
  }

  if (!hasPlatformRole(actor)) {
    redirect("/forbidden");
  }

  return actor;
}
