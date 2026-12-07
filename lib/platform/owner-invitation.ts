import { z } from "zod";

export const OWNER_INVITATION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export const ownerInvitationInputSchema = z.object({
  email: z.string().trim().email().max(255).transform((email) => email.toLowerCase()),
});

export function buildOwnerLoginUrl(baseUrl: string, invitationId: string) {
  const url = new URL("/login", baseUrl);
  url.searchParams.set("invitation", invitationId);
  return url.toString();
}

export function isOwnerInvitationUsable(
  invitation: { status: string; expiresAt: Date | string },
  now = new Date(),
) {
  const expiresAt = invitation.expiresAt instanceof Date
    ? invitation.expiresAt.getTime()
    : new Date(invitation.expiresAt).getTime();

  return invitation.status === "pending" && expiresAt > now.getTime();
}
