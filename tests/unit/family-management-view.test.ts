import assert from "node:assert/strict";
import test from "node:test";
import type { FamilyRow } from "@/lib/academy/queries";
import { filterGroupedGuardians, groupFamilyGuardians } from "@/components/families/family-management-view";

function family(athleteId: string, athlete: string, groupName: string, guardian: FamilyRow["guardians"][number]): FamilyRow {
  return {
    athleteId,
    athlete,
    isActive: true,
    enrollments: [{
      id: `enrollment-${athleteId}`,
      groupId: `group-${athleteId}`,
      groupName,
      monthlyFee: "120.00",
      status: "active",
      enrolledAt: "2026-09-01",
      pausedAt: null,
      endedAt: null,
    }],
    guardians: [guardian],
    balance: 0,
    status: "active",
  };
}

function guardian(overrides: Partial<FamilyRow["guardians"][number]> = {}): FamilyRow["guardians"][number] {
  return {
    linkId: "link-1",
    guardianProfileId: "guardian-1",
    membershipId: "membership-1",
    name: "Apoderado Uno",
    membershipStatus: "active",
    isActive: true,
    isPrimary: true,
    unlinkedAt: null,
    ...overrides,
  };
}

test("groups one guardian once while retaining each child link and history", () => {
  const rows = [
    family("athlete-1", "Atleta Uno", "Sub-50", guardian({ linkId: "link-1" })),
    family("athlete-2", "Atleta Dos", "Sub-20", guardian({ linkId: "link-2" })),
    family("athlete-3", "Ana Tres", "Sub-10", guardian({
      guardianProfileId: "guardian-2",
      name: "Ana Mamá",
      linkId: "link-3",
    })),
  ];
  rows[0].guardians.push(guardian({ linkId: "link-old", isActive: false, unlinkedAt: "2026-09-10" }));

  const grouped = groupFamilyGuardians(rows);

  assert.equal(grouped.length, 2);
  const apoderado = grouped.find((item) => item.guardianProfileId === "guardian-1");
  assert.ok(apoderado);
  assert.equal(apoderado.children.length, 3);
  assert.deepEqual(apoderado.children.map((child) => child.athleteId), ["athlete-2", "athlete-1", "athlete-1"]);
  assert.equal(apoderado.children.filter((child) => child.isActive).length, 2);
  assert.equal(apoderado.children.find((child) => child.linkId === "link-old")?.unlinkedAt, "2026-09-10");
});

test("guardian search matches a linked child or their group without changing grouping", () => {
  const grouped = groupFamilyGuardians([
    family("athlete-1", "Atleta Uno", "Sub-50", guardian()),
    family("athlete-2", "Atleta Dos", "Sub-20", guardian({ linkId: "link-2" })),
  ]);

  assert.equal(filterGroupedGuardians(grouped, "atleta dos").length, 1);
  assert.equal(filterGroupedGuardians(grouped, "sub-20").length, 1);
  assert.equal(filterGroupedGuardians(grouped, "sin coincidencia").length, 0);
});
