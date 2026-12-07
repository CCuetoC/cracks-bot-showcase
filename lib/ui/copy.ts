export type AcademyStatus = "trialing" | "active" | "suspended" | "archived";
export type SubscriptionStatus = "trialing" | "active" | "past_due" | "paused" | "canceled";
export type PaymentStatus = "pending_review" | "needs_review" | "verified" | "rejected";
export type ChargeStatus = "pending" | "partial" | "paid" | "overdue" | "waived" | "cancelled";
export type SessionStatus = "scheduled" | "completed" | "cancelled" | "rescheduled";
export type MembershipStatus = "invited" | "active" | "suspended" | "revoked";
export type InvitationStatus = "pending" | "accepted" | "expired" | "revoked";

const academyStatuses: Record<AcademyStatus, string> = {
  trialing: "En prueba",
  active: "Activa",
  suspended: "Suspendida",
  archived: "Archivada",
};

const subscriptionStatuses: Record<SubscriptionStatus, string> = {
  trialing: "En prueba",
  active: "Activa",
  past_due: "Vencida",
  paused: "Pausada",
  canceled: "Cancelada",
};

const paymentStatuses: Record<PaymentStatus, string> = {
  pending_review: "Recibido · pendiente de revisión",
  needs_review: "Requiere revisión adicional",
  verified: "Verificado y aplicado",
  rejected: "Rechazado por la academia",
};

const chargeStatuses: Record<ChargeStatus, string> = {
  pending: "Pendiente",
  partial: "Pago parcial",
  paid: "Pagado",
  overdue: "Vencido",
  waived: "Condonado",
  cancelled: "Anulado",
};

const sessionStatuses: Record<SessionStatus, string> = {
  scheduled: "Programada",
  completed: "Completada",
  cancelled: "Cancelada",
  rescheduled: "Reprogramada",
};

const membershipStatuses: Record<MembershipStatus, string> = {
  invited: "Invitado",
  active: "Activo",
  suspended: "Suspendido",
  revoked: "Revocado",
};

const invitationStatuses: Record<InvitationStatus, string> = {
  pending: "Pendiente",
  accepted: "Aceptada",
  expired: "Vencida",
  revoked: "Revocada",
};

const roleLabels: Record<string, string> = {
  platform_owner: "Propietario de la plataforma",
  platform_admin: "Administrador de la plataforma",
  platform_support: "Soporte de la plataforma",
  academy_owner: "Propietario de la academia",
  academy_admin: "Administrador de la academia",
  finance: "Finanzas",
  coach: "Entrenador",
  guardian: "Apoderado",
  athlete: "Atleta",
  viewer: "Consulta",
};

export function academyStatusLabel(status: string | null | undefined) {
  return status && status in academyStatuses ? academyStatuses[status as AcademyStatus] : "Sin estado";
}

export function subscriptionStatusLabel(status: string | null | undefined) {
  return status && status in subscriptionStatuses ? subscriptionStatuses[status as SubscriptionStatus] : "Sin suscripción";
}

export function paymentStatusLabel(status: string | null | undefined) {
  return status && status in paymentStatuses ? paymentStatuses[status as PaymentStatus] : "Estado no disponible";
}

export function chargeStatusLabel(status: string | null | undefined, balance?: number) {
  const label = status && status in chargeStatuses ? chargeStatuses[status as ChargeStatus] : "Estado no disponible";
  if ((status === "partial" || status === "overdue") && balance !== undefined) {
    return `${label} · falta ${formatPen(balance)}`;
  }
  return label;
}

export function sessionStatusLabel(status: string | null | undefined) {
  return status && status in sessionStatuses ? sessionStatuses[status as SessionStatus] : "Estado no disponible";
}

export function membershipStatusLabel(status: string | null | undefined) {
  return status && status in membershipStatuses ? membershipStatuses[status as MembershipStatus] : "Estado no disponible";
}

export function invitationStatusLabel(status: string | null | undefined) {
  return status && status in invitationStatuses ? invitationStatuses[status as InvitationStatus] : "Estado no disponible";
}

export function roleLabel(role: string | null | undefined) {
  return role ? roleLabels[role] ?? "Miembro de la academia" : "Sin rol asignado";
}

export function formatPen(value: number) {
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(value);
}

export function pluralize(count: number, singular: string, plural = `${singular}s`) {
  if (plural === `${singular}s`) {
    if (singular.endsWith("ión")) plural = `${singular.slice(0, -3)}iones`;
    else if (singular.endsWith("z")) plural = `${singular.slice(0, -1)}ces`;
  }
  return `${count} ${count === 1 ? singular : plural}`;
}

export const uiCopy = {
  liveData: "Datos en vivo",
  aiVerification: "Verificación automática y revisión manual",
  aiExplanation: "Dos proveedores extraen y comparan monto, fecha y operación. Los casos que no coinciden pasan a revisión manual.",
  telegramInvite: "El apoderado debe abrir el enlace desde Telegram. Para vincular otro hijo, genera una invitación adicional.",
  noData: "Todavía no hay datos para mostrar.",
  noResults: (term: string) => `No encontramos coincidencias para “${term}”.`,
  nextStep: "Completa el siguiente paso para comenzar.",
};
