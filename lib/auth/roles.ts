import type { academyRoleEnum, platformRoleEnum } from "@/db/schema";

export type PlatformRole = (typeof platformRoleEnum.enumValues)[number];
export type AcademyRole = (typeof academyRoleEnum.enumValues)[number];

export const platformDashboardRoles: readonly PlatformRole[] = [
  "platform_owner",
  "platform_admin",
];

export const academyDashboardRoles: readonly AcademyRole[] = [
  "academy_owner",
  "academy_admin",
  "finance",
  "viewer",
];

export const academyPermissions = {
  viewDashboard: ["academy_owner", "academy_admin", "finance", "viewer"],
  manageAcademy: ["academy_owner", "academy_admin"],
  manageBilling: ["academy_owner", "academy_admin", "finance"],
  manageAttendance: ["academy_owner", "academy_admin"],
  reviewPayments: ["academy_owner", "academy_admin", "finance"],
  viewOwnChildren: ["guardian"],
  viewOwnAthletePortal: ["athlete"],
} as const satisfies Record<string, readonly AcademyRole[]>;

export function canAccessPlatformDashboard(role: PlatformRole | null | undefined) {
  return role ? platformDashboardRoles.includes(role) : false;
}

export function canAccessAcademyDashboard(role: AcademyRole | null | undefined) {
  return role ? academyDashboardRoles.includes(role) : false;
}

export function can(
  permission: keyof typeof academyPermissions,
  role: AcademyRole | null | undefined,
) {
  return role
    ? (academyPermissions[permission] as readonly AcademyRole[]).includes(role)
    : false;
}
