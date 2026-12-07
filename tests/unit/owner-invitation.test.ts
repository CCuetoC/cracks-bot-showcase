import assert from "node:assert/strict";
import test from "node:test";
import {
  buildOwnerLoginUrl,
  isOwnerInvitationUsable,
  OWNER_INVITATION_TTL_MS,
  ownerInvitationInputSchema,
} from "@/lib/platform/owner-invitation";

test("owner invitation URLs use the configured origin and the existing invitation id", () => {
  assert.equal(
    buildOwnerLoginUrl("https://app.example.com", "invite-id"),
    "https://app.example.com/login?invitation=invite-id",
  );
  assert.equal(OWNER_INVITATION_TTL_MS, 14 * 24 * 60 * 60 * 1000);
});

test("owner invitation email is validated and normalized", () => {
  assert.deepEqual(ownerInvitationInputSchema.parse({ email: "  Owner@Example.com " }), {
    email: "owner@example.com",
  });
  assert.equal(ownerInvitationInputSchema.safeParse({ email: "not-an-email" }).success, false);
  assert.equal(ownerInvitationInputSchema.safeParse({ email: "x".repeat(250) + "@example.com" }).success, false);
});

test("only unexpired pending owner invitations can be copied as current", () => {
  const now = new Date("2026-09-26T00:00:00.000Z");
  assert.equal(isOwnerInvitationUsable({ status: "pending", expiresAt: "2026-09-27T00:00:00.000Z" }, now), true);
  assert.equal(isOwnerInvitationUsable({ status: "pending", expiresAt: now }, now), false);
  assert.equal(isOwnerInvitationUsable({ status: "revoked", expiresAt: "2026-09-27T00:00:00.000Z" }, now), false);
});
