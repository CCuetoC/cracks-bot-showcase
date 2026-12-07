import assert from "node:assert/strict";
import test from "node:test";
import { getAcademyStatusChange } from "@/lib/platform/audit-events";

test("exposes only a known academy status from academy update audit metadata", () => {
  assert.equal(
    getAcademyStatusChange({ changes: { status: "suspended" } }, "academy.updated", "academy"),
    "suspended",
  );
  assert.equal(
    getAcademyStatusChange({ changes: { status: "archived", ownerEmail: "private@example.com" } }, "academy.updated", "academy"),
    "archived",
  );
});

test("ignores unknown states and metadata from other event types", () => {
  assert.equal(getAcademyStatusChange({ changes: { status: "deleted" } }, "academy.updated", "academy"), null);
  assert.equal(getAcademyStatusChange({ changes: { status: "suspended" } }, "member.updated", "academy"), null);
  assert.equal(getAcademyStatusChange({ changes: { status: "suspended" } }, "academy.updated", "member"), null);
  assert.equal(getAcademyStatusChange(null, "academy.updated", "academy"), null);
});
