import { and, asc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { formatLimaDateTime } from "@/lib/time";
import {
  academySettings,
  academyInvitations,
  academies,
  academyMemberships,
  athletes,
  attendance,
  auditLogs,
  billingCharges,
  enrollments,
  guardianAthletes,
  guardianProfiles,
  paymentReceipts,
  trainingGroups,
  trainingGroupSchedules,
  trainingSessions,
  users,
} from "@/db/schema";

function localDate(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function daysBetween(from: string, to: string) {
  const start = new Date(`${from}T00:00:00Z`).getTime();
  const end = new Date(`${to}T00:00:00Z`).getTime();
  return Math.floor((end - start) / 86400000);
}

export type DebtRow = {
  id: string;
  athlete: string;
  group: string;
  guardian: string;
  amount: number;
  paidAmount: number;
  balance: number;
  dueDate: string;
  billingPeriod: string;
  status: string;
  daysOverdue: number;
};

export async function getAcademyDebtReport(academyId: string): Promise<DebtRow[]> {
  const db = getDb();
  const [academy] = await db
    .select({ timezone: academies.timezone })
    .from(academies)
    .where(eq(academies.id, academyId))
    .limit(1);
  const today = localDate(new Date(), academy?.timezone ?? "America/Lima");

  const rows = await db
    .select({
      id: billingCharges.id,
      athleteFirstName: athletes.firstName,
      athleteLastName: athletes.lastName,
      groupName: trainingGroups.name,
      dueDate: billingCharges.dueDate,
      billingPeriod: billingCharges.billingPeriod,
      amount: billingCharges.amount,
      paidAmount: billingCharges.paidAmount,
      status: billingCharges.status,
      guardianName: users.fullName,
    })
    .from(billingCharges)
    .innerJoin(athletes, and(eq(athletes.id, billingCharges.athleteId), eq(athletes.academyId, academyId)))
    .leftJoin(
      enrollments,
      and(
        eq(enrollments.academyId, academyId),
        eq(enrollments.id, billingCharges.enrollmentId),
      ),
    )
    .leftJoin(trainingGroups, and(eq(trainingGroups.id, enrollments.groupId), eq(trainingGroups.academyId, academyId)))
    .leftJoin(guardianAthletes, and(eq(guardianAthletes.academyId, academyId), eq(guardianAthletes.athleteId, billingCharges.athleteId), eq(guardianAthletes.isActive, true), eq(guardianAthletes.isPrimary, true)))
    .leftJoin(guardianProfiles, and(eq(guardianProfiles.id, guardianAthletes.guardianProfileId), eq(guardianProfiles.academyId, academyId)))
    .leftJoin(users, eq(users.id, guardianProfiles.userId))
    .where(
      and(
        eq(billingCharges.academyId, academyId),
        ne(billingCharges.status, "paid"),
        ne(billingCharges.status, "waived"),
        ne(billingCharges.status, "cancelled"),
      ),
    )
    .orderBy(asc(billingCharges.dueDate), asc(athletes.lastName), asc(athletes.firstName));

  return rows.map((row) => {
    const amount = Number(row.amount);
    const paidAmount = Number(row.paidAmount);
    const balance = Math.max(0, amount - paidAmount);
    const daysOverdue = Math.max(0, daysBetween(row.dueDate, today));
    return {
      id: row.id,
      athlete: `${row.athleteFirstName} ${row.athleteLastName}`,
      group: row.groupName ?? "Sin grupo",
      guardian: row.guardianName ?? "Sin apoderado vinculado",
      amount,
      paidAmount,
      balance,
      dueDate: row.dueDate,
      billingPeriod: row.billingPeriod,
      status: daysOverdue > 0 && row.status === "pending" ? "overdue" : row.status,
      daysOverdue,
    };
  });
}

export type FamilyEnrollment = {
  id: string;
  groupId: string;
  groupName: string;
  status: "active" | "paused" | "ended";
  monthlyFee: string;
  enrolledAt: string;
  pausedAt: string | null;
  endedAt: string | null;
};

export type FamilyGuardian = {
  linkId: string;
  guardianProfileId: string;
  membershipId: string;
  name: string;
  membershipStatus: "invited" | "active" | "suspended" | "revoked";
  isActive: boolean;
  isPrimary: boolean;
  unlinkedAt: string | null;
};

export type FamilyRow = {
  athleteId: string;
  athlete: string;
  isActive: boolean;
  enrollments: FamilyEnrollment[];
  guardians: FamilyGuardian[];
  balance: number;
  status: string;
};

export async function getAcademyFamilies(academyId: string): Promise<FamilyRow[]> {
  const db = getDb();
  const athleteRows = await db
    .select({
      athleteId: athletes.id,
      firstName: athletes.firstName,
      lastName: athletes.lastName,
      isActive: athletes.isActive,
    })
    .from(athletes)
    .where(eq(athletes.academyId, academyId))
    .orderBy(asc(athletes.lastName), asc(athletes.firstName));

  const athleteIds = athleteRows.map((row) => row.athleteId);
  if (athleteIds.length === 0) return [];

  const [guardianRows, enrollmentRows, chargeRows] = await Promise.all([
    db
      .select({
        athleteId: guardianAthletes.athleteId,
        linkId: guardianAthletes.id,
        guardianProfileId: guardianProfiles.id,
        membershipId: guardianProfiles.membershipId,
        name: users.fullName,
        membershipStatus: academyMemberships.status,
        isActive: guardianAthletes.isActive,
        isPrimary: guardianAthletes.isPrimary,
        unlinkedAt: guardianAthletes.unlinkedAt,
      })
      .from(guardianAthletes)
      .innerJoin(guardianProfiles, and(eq(guardianProfiles.id, guardianAthletes.guardianProfileId), eq(guardianProfiles.academyId, academyId)))
      .innerJoin(academyMemberships, and(eq(academyMemberships.id, guardianProfiles.membershipId), eq(academyMemberships.academyId, academyId)))
      .innerJoin(users, eq(users.id, guardianProfiles.userId))
      .where(and(eq(guardianAthletes.academyId, academyId), inArray(guardianAthletes.athleteId, athleteIds))),
    db
      .select({
        id: enrollments.id,
        athleteId: enrollments.athleteId,
        groupId: enrollments.groupId,
        groupName: trainingGroups.name,
        status: enrollments.status,
        monthlyFee: enrollments.monthlyFee,
        enrolledAt: enrollments.enrolledAt,
        pausedAt: enrollments.pausedAt,
        endedAt: enrollments.endedAt,
      })
      .from(enrollments)
      .innerJoin(trainingGroups, and(eq(trainingGroups.id, enrollments.groupId), eq(trainingGroups.academyId, academyId)))
      .where(and(eq(enrollments.academyId, academyId), inArray(enrollments.athleteId, athleteIds)))
      .orderBy(asc(enrollments.enrolledAt)),
    db
      .select({ athleteId: billingCharges.athleteId, amount: billingCharges.amount, paidAmount: billingCharges.paidAmount, status: billingCharges.status })
      .from(billingCharges)
      .where(and(eq(billingCharges.academyId, academyId), inArray(billingCharges.athleteId, athleteIds), ne(billingCharges.status, "cancelled"), ne(billingCharges.status, "waived"))),
  ]);

  const guardiansByAthlete = new Map<string, FamilyGuardian[]>();
  for (const row of guardianRows) {
    const current = guardiansByAthlete.get(row.athleteId) ?? [];
    current.push({
      linkId: row.linkId,
      guardianProfileId: row.guardianProfileId,
      membershipId: row.membershipId,
      name: row.name,
      membershipStatus: row.membershipStatus,
      isActive: row.isActive,
      isPrimary: row.isPrimary,
      unlinkedAt: row.unlinkedAt?.toISOString() ?? null,
    });
    guardiansByAthlete.set(row.athleteId, current);
  }

  const enrollmentsByAthlete = new Map<string, FamilyEnrollment[]>();
  for (const row of enrollmentRows) {
    const current = enrollmentsByAthlete.get(row.athleteId) ?? [];
    current.push({
      id: row.id,
      groupId: row.groupId,
      groupName: row.groupName,
      status: row.status,
      monthlyFee: row.monthlyFee,
      enrolledAt: row.enrolledAt,
      pausedAt: row.pausedAt?.toISOString() ?? null,
      endedAt: row.endedAt,
    });
    enrollmentsByAthlete.set(row.athleteId, current);
  }

  const chargesByAthlete = new Map<string, { balance: number; status: string }>();
  for (const row of chargeRows) {
    const current = chargesByAthlete.get(row.athleteId) ?? { balance: 0, status: "paid" };
    current.balance += Math.max(0, Number(row.amount) - Number(row.paidAmount));
    if (row.status !== "paid") current.status = row.status;
    chargesByAthlete.set(row.athleteId, current);
  }

  return athleteRows.map((row) => {
    const charge = chargesByAthlete.get(row.athleteId) ?? { balance: 0, status: "pending" };
    return {
      athleteId: row.athleteId,
      athlete: `${row.firstName} ${row.lastName}`,
      isActive: row.isActive,
      enrollments: enrollmentsByAthlete.get(row.athleteId) ?? [],
      guardians: guardiansByAthlete.get(row.athleteId) ?? [],
      balance: charge.balance,
      status: charge.balance <= 0 ? "paid" : charge.status,
    };
  });
}

export type PaymentQueueRow = {
  id: string;
  athleteId: string;
  athlete: string;
  guardian: string;
  billingPeriod: string;
  amount: number;
  extractedAmount: number | null;
  method: "yape" | "plin";
  operation: string;
  status: "pending_review" | "verified" | "rejected" | "needs_review";
  submittedAt: string;
  confidence: number | null;
  reason: string | null;
};

export async function getPaymentQueue(academyId: string): Promise<PaymentQueueRow[]> {
  const rows = await getDb()
    .select({
      id: paymentReceipts.id,
      athleteId: paymentReceipts.athleteId,
      athleteFirstName: athletes.firstName,
      athleteLastName: athletes.lastName,
      guardianName: users.fullName,
      billingPeriod: paymentReceipts.billingPeriod,
      amount: paymentReceipts.declaredAmount,
      extractedAmount: paymentReceipts.extractedAmount,
      method: paymentReceipts.method,
      operationNumber: paymentReceipts.operationNumber,
      status: paymentReceipts.status,
      submittedAt: paymentReceipts.submittedAt,
      confidence: paymentReceipts.aiConfidence,
      reason: paymentReceipts.rejectionReason,
    })
    .from(paymentReceipts)
    .innerJoin(athletes, and(eq(athletes.id, paymentReceipts.athleteId), eq(athletes.academyId, academyId)))
    .leftJoin(guardianProfiles, and(eq(guardianProfiles.id, paymentReceipts.guardianProfileId), eq(guardianProfiles.academyId, academyId)))
    .leftJoin(users, eq(users.id, guardianProfiles.userId))
    .where(eq(paymentReceipts.academyId, academyId))
    .orderBy(sql`${paymentReceipts.submittedAt} desc`);

  return rows.map((row) => ({
    id: row.id,
    athleteId: row.athleteId,
    athlete: `${row.athleteFirstName} ${row.athleteLastName}`,
    guardian: row.guardianName ?? "Atleta o Telegram",
    billingPeriod: row.billingPeriod,
    amount: Number(row.amount),
    extractedAmount: row.extractedAmount === null ? null : Number(row.extractedAmount),
    method: row.method,
    operation: row.operationNumber ?? "pendiente",
    status: row.status,
    submittedAt: row.submittedAt.toISOString(),
    confidence: row.confidence === null ? null : Number(row.confidence),
    reason: row.reason,
  }));
}

export type PaymentReviewCharge = {
  id: string;
  athleteId: string;
  billingPeriod: string;
  amount: number;
  paidAmount: number;
  balance: number;
};

export async function getPaymentReviewCharges(academyId: string): Promise<PaymentReviewCharge[]> {
  const rows = await getDb()
    .select({
      id: billingCharges.id,
      athleteId: billingCharges.athleteId,
      billingPeriod: billingCharges.billingPeriod,
      amount: billingCharges.amount,
      paidAmount: billingCharges.paidAmount,
    })
    .from(billingCharges)
    .where(and(
      eq(billingCharges.academyId, academyId),
      ne(billingCharges.status, "paid"),
      ne(billingCharges.status, "waived"),
      ne(billingCharges.status, "cancelled"),
    ));

  return rows.map((row) => ({
    id: row.id,
    athleteId: row.athleteId,
    billingPeriod: row.billingPeriod,
    amount: Number(row.amount),
    paidAmount: Number(row.paidAmount),
    balance: Math.max(0, Number(row.amount) - Number(row.paidAmount)),
  }));
}

export async function getAcademyOverview(academyId: string) {
  const db = getDb();
  const [academy] = await db
    .select({ id: academies.id, displayName: academies.displayName, timezone: academies.timezone })
    .from(academies)
    .where(eq(academies.id, academyId))
    .limit(1);
  if (!academy) return null;

  const today = localDate(new Date(), academy.timezone);
  const [[athleteCount], [groupCount], [debtTotals]] = await Promise.all([
    db.select({ value: sql<number>`count(distinct ${enrollments.athleteId})` }).from(enrollments).innerJoin(athletes, and(eq(athletes.id, enrollments.athleteId), eq(athletes.academyId, academyId), eq(athletes.isActive, true))).where(and(eq(enrollments.academyId, academyId), eq(enrollments.status, "active"))),
    db.select({ value: sql<number>`count(*)` }).from(trainingGroups).where(and(eq(trainingGroups.academyId, academyId), eq(trainingGroups.isActive, true))),
    db.select({ balance: sql<string>`coalesce(sum(${billingCharges.amount} - ${billingCharges.paidAmount}), 0)`, families: sql<number>`count(distinct ${billingCharges.athleteId})` }).from(billingCharges).where(and(eq(billingCharges.academyId, academyId), ne(billingCharges.status, "paid"), ne(billingCharges.status, "waived"), ne(billingCharges.status, "cancelled"))),
  ]);

  const todaySessions = await db
    .select({ id: trainingSessions.id, groupName: trainingGroups.name, sessionDate: trainingSessions.sessionDate, startTime: trainingSessions.startTime, endTime: trainingSessions.endTime, location: trainingSessions.location, status: trainingSessions.status })
    .from(trainingSessions)
    .innerJoin(trainingGroups, and(eq(trainingGroups.id, trainingSessions.groupId), eq(trainingGroups.academyId, academyId)))
    .where(and(eq(trainingSessions.academyId, academyId), eq(trainingSessions.sessionDate, today), ne(trainingSessions.status, "cancelled")))
    .orderBy(asc(trainingSessions.startTime));

  const sessionIds = todaySessions.map((session) => session.id);
  const attendanceRows = sessionIds.length
    ? await db.select({ status: attendance.status }).from(attendance).where(and(eq(attendance.academyId, academyId), inArray(attendance.sessionId, sessionIds)))
    : [];
  const marked = attendanceRows.filter((row) => row.status !== "pending").length;
  const present = attendanceRows.filter((row) => row.status === "present" || row.status === "late").length;
  const nextSession = await db
    .select({ id: trainingSessions.id, groupName: trainingGroups.name, sessionDate: trainingSessions.sessionDate, startTime: trainingSessions.startTime, endTime: trainingSessions.endTime, location: trainingSessions.location })
    .from(trainingSessions)
    .innerJoin(trainingGroups, and(eq(trainingGroups.id, trainingSessions.groupId), eq(trainingGroups.academyId, academyId)))
    .where(and(eq(trainingSessions.academyId, academyId), gte(trainingSessions.sessionDate, today), eq(trainingSessions.status, "scheduled")))
    .orderBy(asc(trainingSessions.sessionDate), asc(trainingSessions.startTime))
    .limit(1);

  return {
    academy,
    today,
    activeAthletes: Number(athleteCount?.value ?? 0),
    activeGroups: Number(groupCount?.value ?? 0),
    debtTotal: Number(debtTotals?.balance ?? 0),
    debtAthletes: Number(debtTotals?.families ?? 0),
    attendancePercent: marked ? Math.round((present / marked) * 100) : null,
    todaySessions,
    nextSession: nextSession[0] ?? null,
  };
}

export type AcademyOnboardingStep = {
  id: string;
  label: string;
  description: string;
  href: string;
  complete: boolean;
  blockedBy?: string;
};

/**
 * Computes first-value progress from existing domain records. It intentionally
 * does not create an onboarding table or persist UI-only state.
 */
export async function getAcademyOnboarding(academyId: string): Promise<AcademyOnboardingStep[]> {
  const db = getDb();
  const [settings, [groupCount], [athleteCount], [enrollmentCount], [chargeCount], [scheduleCount], [sessionCount], [invitationCount], [attendanceCount], [paymentCount]] = await Promise.all([
    db.select({ academyId: academySettings.academyId }).from(academySettings).where(eq(academySettings.academyId, academyId)).limit(1),
    db.select({ value: sql<number>`count(*)` }).from(trainingGroups).where(and(eq(trainingGroups.academyId, academyId), eq(trainingGroups.isActive, true))),
    db.select({ value: sql<number>`count(*)` }).from(athletes).where(and(eq(athletes.academyId, academyId), eq(athletes.isActive, true))),
    db.select({ value: sql<number>`count(*)` }).from(enrollments).where(and(eq(enrollments.academyId, academyId), eq(enrollments.status, "active"))),
    db.select({ value: sql<number>`count(*)` }).from(billingCharges).where(eq(billingCharges.academyId, academyId)),
    db.select({ value: sql<number>`count(*)` }).from(trainingGroupSchedules).where(and(eq(trainingGroupSchedules.academyId, academyId), eq(trainingGroupSchedules.isActive, true))),
    db.select({ value: sql<number>`count(*)` }).from(trainingSessions).where(eq(trainingSessions.academyId, academyId)),
    db.select({ value: sql<number>`count(*)` }).from(academyInvitations).where(eq(academyInvitations.academyId, academyId)),
    db.select({ value: sql<number>`count(*)` }).from(attendance).where(eq(attendance.academyId, academyId)),
    db.select({ value: sql<number>`count(*)` }).from(paymentReceipts).where(eq(paymentReceipts.academyId, academyId)),
  ]);
  const value = (row: { value?: number } | undefined) => Number(row?.value ?? 0);
  const groups = value(groupCount);
  const athletesCount = value(athleteCount);
  const enrollmentsCount = value(enrollmentCount);
  const charges = value(chargeCount);
  const schedules = value(scheduleCount);
  const sessions = value(sessionCount);
  const invitations = value(invitationCount);
  const attendances = value(attendanceCount);
  const payments = value(paymentCount);

  return [
    { id: "settings", label: "Configura los datos de la academia", description: "Define nombre, zona horaria, tarifa y medios de pago.", href: "/settings", complete: settings.length > 0 },
    { id: "group", label: "Crea tu primer grupo", description: "Los grupos organizan atletas, horarios y mensualidades.", href: "/schedules#groups", complete: groups > 0 },
    { id: "athlete", label: "Registra el primer atleta", description: "Añade un atleta y asígnalo a un grupo con matrícula activa.", href: "/families#athletes", complete: athletesCount > 0 && enrollmentsCount > 0, blockedBy: groups === 0 ? "Primero crea un grupo." : undefined },
    { id: "charge", label: "Genera el primer cargo", description: "Crea la mensualidad desde la tarifa real de la matrícula.", href: "/families#charges", complete: charges > 0, blockedBy: enrollmentsCount === 0 ? "Primero registra una matrícula activa." : undefined },
    { id: "schedule", label: "Crea un horario y genera sesiones", description: "Define turnos y genera las próximas sesiones para pasar asistencia.", href: "/schedules#calendar", complete: schedules > 0 && sessions > 0, blockedBy: groups === 0 ? "Primero crea un grupo." : undefined },
    { id: "invitation", label: "Invita al primer apoderado o atleta adulto", description: "Comparte un enlace seguro que se abre dentro de Telegram.", href: "/families#invitations", complete: invitations > 0, blockedBy: athletesCount === 0 ? "Primero registra un atleta." : undefined },
    { id: "attendance", label: "Registra la primera asistencia", description: "Abre una sesión generada y marca el estado de cada atleta.", href: "/attendance", complete: attendances > 0, blockedBy: sessions === 0 ? "Primero genera sesiones." : undefined },
    { id: "payment", label: "Recibe el primer comprobante", description: "El consenso automático ayuda a revisar el pago; las excepciones pasan a una persona.", href: "/payments", complete: payments > 0, blockedBy: invitations === 0 ? "Primero invita a un apoderado o atleta adulto." : undefined },
  ];
}

export async function generateMonthlyCharges(input: {
  academyId: string;
  billingPeriod: string;
  createdByUserId: string;
}) {
  const db = getDb();
  const [settings] = await db
    .select({ billingDay: academySettings.billingDay })
    .from(academySettings)
    .where(eq(academySettings.academyId, input.academyId))
    .limit(1);
  const [year, month] = input.billingPeriod.split("-").map(Number);
  const dueDay = Math.min(settings?.billingDay ?? 5, new Date(Date.UTC(year, month, 0)).getUTCDate());
  const dueDate = `${input.billingPeriod}-${String(dueDay).padStart(2, "0")}`;
  const enrollmentRows = await db
    .select({ id: enrollments.id, athleteId: enrollments.athleteId, monthlyFee: enrollments.monthlyFee })
    .from(enrollments)
    .innerJoin(athletes, and(eq(athletes.id, enrollments.athleteId), eq(athletes.academyId, input.academyId), eq(athletes.isActive, true)))
    .where(and(eq(enrollments.academyId, input.academyId), eq(enrollments.status, "active")));
  const uniqueAthletes = new Map<string, (typeof enrollmentRows)[number]>();
  for (const enrollment of enrollmentRows) {
    if (!uniqueAthletes.has(enrollment.athleteId)) uniqueAthletes.set(enrollment.athleteId, enrollment);
  }
  if (uniqueAthletes.size === 0) return { created: 0, requested: 0 };
  const inserted = await db
    .insert(billingCharges)
    .values(
      [...uniqueAthletes.values()].map((enrollment) => ({
        academyId: input.academyId,
        athleteId: enrollment.athleteId,
        enrollmentId: enrollment.id,
        billingPeriod: input.billingPeriod,
        dueDate,
        amount: enrollment.monthlyFee,
        createdByUserId: input.createdByUserId,
      })),
    )
    .onConflictDoNothing({ target: [billingCharges.academyId, billingCharges.athleteId, billingCharges.billingPeriod] })
    .returning({ id: billingCharges.id });
  return { created: inserted.length, requested: uniqueAthletes.size };
}

export async function getAcademyPaymentSummary(academyId: string) {
  const [summary] = await getDb()
    .select({
      received: sql<number>`count(*)`,
      pending: sql<number>`count(*) filter (where ${paymentReceipts.status} in ('pending_review', 'needs_review'))`,
      verified: sql<number>`count(*) filter (where ${paymentReceipts.status} = 'verified')`,
    })
    .from(paymentReceipts)
    .where(eq(paymentReceipts.academyId, academyId));
  return {
    received: Number(summary?.received ?? 0),
    pending: Number(summary?.pending ?? 0),
    verified: Number(summary?.verified ?? 0),
  };
}

export async function getSessionRoster(academyId: string, sessionId: string) {
  const db = getDb();
  const [session] = await db
    .select({ groupId: trainingSessions.groupId })
    .from(trainingSessions)
    .where(and(eq(trainingSessions.id, sessionId), eq(trainingSessions.academyId, academyId)))
    .limit(1);
  if (!session) return null;

  const rows = await db
    .select({
      id: athletes.id,
      firstName: athletes.firstName,
      lastName: athletes.lastName,
      number: athletes.jerseyNumber,
      status: attendance.status,
    })
    .from(enrollments)
    .innerJoin(athletes, and(eq(athletes.id, enrollments.athleteId), eq(athletes.academyId, academyId), eq(athletes.isActive, true)))
    .leftJoin(attendance, and(eq(attendance.academyId, academyId), eq(attendance.sessionId, sessionId), eq(attendance.athleteId, athletes.id)))
    .where(and(eq(enrollments.academyId, academyId), eq(enrollments.groupId, session.groupId), eq(enrollments.status, "active")))
    .orderBy(asc(athletes.lastName), asc(athletes.firstName));

  return rows.map((row) => ({
    id: row.id,
    name: `${row.firstName} ${row.lastName}`,
    number: row.number ?? 0,
    status: row.status ?? "pending",
  }));
}

export async function getAcademyActivity(academyId: string) {
  const rows = await getDb()
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      entityType: auditLogs.entityType,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .where(eq(auditLogs.academyId, academyId))
    .orderBy(sql`${auditLogs.createdAt} desc`)
    .limit(6);

  return rows.map((row) => {
    const tone: "amber" | "blue" = row.action.includes("failed") || row.action.includes("rejected") ? "amber" : "blue";
    return {
    id: row.id,
    label: row.action.replaceAll(".", " · "),
    detail: row.entityType.replaceAll("_", " "),
    time: formatLimaDateTime(row.createdAt),
    tone,
    };
  });
}
