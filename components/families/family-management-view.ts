import type { FamilyRow } from "@/lib/academy/queries";

type FamilyGuardian = FamilyRow["guardians"][number];

export type GroupedGuardianChild = {
  athleteId: string;
  athleteName: string;
  groupNames: string[];
  currentGroupNames: string[];
  linkId: string;
  isActive: boolean;
  isPrimary: boolean;
  unlinkedAt: string | null;
};

export type GroupedGuardian = {
  guardianProfileId: string;
  name: string;
  membershipStatus: FamilyGuardian["membershipStatus"];
  children: GroupedGuardianChild[];
};

export function groupFamilyGuardians(families: FamilyRow[]): GroupedGuardian[] {
  const guardians = new Map<string, GroupedGuardian>();

  for (const family of families) {
    for (const guardian of family.guardians) {
      let grouped = guardians.get(guardian.guardianProfileId);
      if (!grouped) {
        grouped = {
          guardianProfileId: guardian.guardianProfileId,
          name: guardian.name,
          membershipStatus: guardian.membershipStatus,
          children: [],
        };
        guardians.set(guardian.guardianProfileId, grouped);
      }

      grouped.children.push({
        athleteId: family.athleteId,
        athleteName: family.athlete,
        groupNames: [...new Set(family.enrollments.map((enrollment) => enrollment.groupName))],
        currentGroupNames: [...new Set(family.enrollments.filter((enrollment) => enrollment.status !== "ended").map((enrollment) => enrollment.groupName))],
        linkId: guardian.linkId,
        isActive: guardian.isActive,
        isPrimary: guardian.isPrimary,
        unlinkedAt: guardian.unlinkedAt,
      });
    }
  }

  return [...guardians.values()]
    .map((guardian) => ({
      ...guardian,
      children: guardian.children.sort((a, b) => a.athleteName.localeCompare(b.athleteName, "es")),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
}

export function filterGroupedGuardians(guardians: GroupedGuardian[], query: string): GroupedGuardian[] {
  const normalized = query.trim().toLocaleLowerCase("es");
  if (!normalized) return guardians;

  return guardians.filter((guardian) => {
    const childText = guardian.children.flatMap((child) => [child.athleteName, ...child.groupNames]).join(" ");
    return `${guardian.name} ${childText}`.toLocaleLowerCase("es").includes(normalized);
  });
}
