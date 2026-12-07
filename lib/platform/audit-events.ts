import type { AcademyStatus } from "@/lib/ui/copy";

const academyStatuses = new Set<AcademyStatus>(["trialing", "active", "suspended", "archived"]);

export function getAcademyStatusChange(
  metadata: unknown,
  action: string,
  entityType: string,
): AcademyStatus | null {
  if (action !== "academy.updated" || entityType !== "academy" || !metadata || typeof metadata !== "object") {
    return null;
  }

  const changes = (metadata as Record<string, unknown>).changes;
  if (!changes || typeof changes !== "object") return null;

  const status = (changes as Record<string, unknown>).status;
  return typeof status === "string" && academyStatuses.has(status as AcademyStatus)
    ? (status as AcademyStatus)
    : null;
}
