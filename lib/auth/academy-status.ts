import type { academyStatusEnum } from "@/db/schema";

export type AcademyStatus = (typeof academyStatusEnum.enumValues)[number];

/** Suspended and archived tenants retain their data but cannot run operations. */
export function isAcademyAccessBlocked(status: AcademyStatus) {
  return status === "suspended" || status === "archived";
}
