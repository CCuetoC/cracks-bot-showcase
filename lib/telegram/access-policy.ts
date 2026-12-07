import type {
  academyRoleEnum,
  academyStatusEnum,
  membershipStatusEnum,
} from "@/db/schema";

export type TelegramAccessSnapshot = {
  academies: readonly unknown[];
  platformRole?: string | null;
};

export type TelegramAccessRecord = {
  academyId: string;
  academyName: string;
  academyStatus: (typeof academyStatusEnum.enumValues)[number];
  membershipStatus: (typeof membershipStatusEnum.enumValues)[number];
  bindingActive: boolean;
  role: (typeof academyRoleEnum.enumValues)[number];
};

export function canShowTelegramMenu(access: TelegramAccessSnapshot) {
  return access.academies.length > 0 || Boolean(access.platformRole);
}

function academyReference(records: TelegramAccessRecord[]) {
  const names = [...new Set(
    records
      .map(({ academyName }) => academyName.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 120))
      .filter(Boolean),
  )];

  if (names.length === 0) return "la academia";
  if (names.length === 1) return `la academia «${names[0]}»`;
  const nameList = `${names.slice(0, -1).map((name) => `«${name}»`).join(", ")} y «${names.at(-1)}»`;
  return `las academias ${nameList}`;
}

/** Explains why a previously linked Telegram user has no operational academy access. */
export function telegramAccessRestrictionMessage(records: TelegramAccessRecord[]) {
  const relevant = records.filter(({ role }) => role !== "coach");
  const messages: string[] = [];
  const memberSuspended = relevant.filter(
    ({ membershipStatus, bindingActive }) => membershipStatus === "suspended" && bindingActive,
  );
  const memberRevoked = relevant.filter(
    ({ membershipStatus, bindingActive }) =>
      membershipStatus === "revoked" || (!bindingActive && membershipStatus !== "suspended"),
  );
  const activeMemberships = relevant.filter(
    ({ membershipStatus, bindingActive }) => membershipStatus === "active" && bindingActive,
  );
  const academySuspended = activeMemberships.filter(({ academyStatus }) => academyStatus === "suspended");
  const academyArchived = activeMemberships.filter(({ academyStatus }) => academyStatus === "archived");
  const invitationPending = relevant.filter(
    ({ membershipStatus, bindingActive }) => membershipStatus === "invited" && bindingActive,
  );

  if (memberSuspended.length) {
    messages.push(
      `Tu acceso en ${academyReference(memberSuspended)} está pausado. Contacta a la administración para más información.`,
    );
  }
  if (memberRevoked.length) {
    messages.push(
      `Tu vinculación con ${academyReference(memberRevoked)} ya no está activa. Si necesitas recuperar el acceso, contacta a la administración.`,
    );
  }
  if (academySuspended.length) {
    messages.push(
      `El acceso a ${academyReference(academySuspended)} está temporalmente suspendido. Las funciones del bot no están disponibles por ahora. Contacta a la administración para más información.`,
    );
  }
  if (academyArchived.length) {
    const archiveVerb = academyArchived.length === 1 ? "está archivada" : "están archivadas";
    messages.push(
      `${academyReference(academyArchived)} ${archiveVerb} y sus funciones no están disponibles en Telegram. Si esperabas poder usarla, contacta a la administración.`,
    );
  }
  if (invitationPending.length) {
    messages.push(
      `Tu acceso a ${academyReference(invitationPending)} aún no está activado. Contacta a la administración para revisar tu invitación.`,
    );
  }

  return messages.length ? messages.join("\n\n") : null;
}
