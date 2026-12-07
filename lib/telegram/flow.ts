import { createHash } from "node:crypto";
import { and, asc, desc, eq, gte, gt, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { isAcademyAccessBlocked } from "@/lib/auth/academy-status";
import { telegramAccessRestrictionMessage as formatTelegramAccessRestrictionMessage } from "@/lib/telegram/access-policy";
import {
  academyMemberships,
  academyInvitations,
  academies,
  academySettings,
  athletes,
  attendance,
  billingCharges,
  enrollments,
  guardianAthletes,
  guardianProfiles,
  paymentReceipts,
  platformMembers,
  scheduleExceptions,
  telegramBindings,
  telegramFlowSessions,
  trainingGroups,
  trainingSessions,
  users,
} from "@/db/schema";

const FLOW_TTL_MS = 20 * 60 * 1000;

export function currentBillingPeriod(date = new Date()) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

type SportStatus = "active" | "paused" | "ended" | "unassigned";

function athleteSportStatusSql() {
  return sql<SportStatus>`case
    when ${athletes.isActive} = false then 'ended'
    when exists (
      select 1 from enrollments e
      where e.academy_id = ${athletes.academyId}
        and e.athlete_id = ${athletes.id}
        and e.status = 'active'
    ) then 'active'
    when exists (
      select 1 from enrollments e
      where e.academy_id = ${athletes.academyId}
        and e.athlete_id = ${athletes.id}
        and e.status = 'paused'
    ) then 'paused'
    else 'unassigned'
  end`;
}

export async function ensureTelegramUser(input: {
  telegramUserId: string;
  fullName: string;
}) {
  const db = getDb();
  const [user] = await db
    .insert(users)
    .values({
      telegramUserId: input.telegramUserId,
      fullName: input.fullName,
      status: "active",
    })
    .onConflictDoUpdate({
      target: users.telegramUserId,
      set: {
        fullName: input.fullName,
        status: "active",
        updatedAt: new Date(),
      },
    })
    .returning();

  return user;
}

export async function acceptTelegramInvitation(input: {
  token: string;
  telegramUserId: string;
  chatId: string;
  fullName: string;
}) {
  const db = getDb();
  const tokenHash = createHash("sha256").update(input.token).digest("hex");
  const now = new Date();
  const user = await ensureTelegramUser({
    telegramUserId: input.telegramUserId,
    fullName: input.fullName,
  });
  const [invitation] = await db
    .select()
    .from(academyInvitations)
    .where(
      and(
        eq(academyInvitations.tokenHash, tokenHash),
        or(
          eq(academyInvitations.status, "pending"),
          eq(academyInvitations.status, "accepted"),
        ),
        gt(academyInvitations.expiresAt, now),
      ),
    )
    .limit(1);

  if (!invitation) {
    return null;
  }

  if (
    invitation.status === "accepted" &&
    invitation.acceptedByUserId &&
    invitation.acceptedByUserId !== user.id
  ) {
    return null;
  }

  if (invitation.role !== "guardian" && invitation.role !== "athlete") {
    return null;
  }

  const [priorMembership] = await db
    .select({ status: academyMemberships.status, role: academyMemberships.role })
    .from(academyMemberships)
    .where(and(
      eq(academyMemberships.academyId, invitation.academyId),
      eq(academyMemberships.userId, user.id),
    ))
    .limit(1);
  if (
    invitation.status === "accepted" &&
    priorMembership &&
    (priorMembership.status !== "active" || priorMembership.role !== invitation.role)
  ) {
    return null;
  }

  const [academy] = await db
    .select({ displayName: academies.displayName, status: academies.status })
    .from(academies)
    .where(eq(academies.id, invitation.academyId))
    .limit(1);

  if (!academy || isAcademyAccessBlocked(academy.status)) {
    return null;
  }

  let adultAthleteId: string | null = null;
  let adultAthleteUserId: string | null = null;
  if (invitation.role === "athlete") {
    if (!invitation.athleteId) {
      return null;
    }

    const [adultAthlete] = await db
      .select({ id: athletes.id, userId: athletes.userId })
      .from(athletes)
      .where(
        and(
          eq(athletes.id, invitation.athleteId),
          eq(athletes.academyId, invitation.academyId),
          eq(athletes.isActive, true),
          or(isNull(athletes.userId), eq(athletes.userId, user.id)),
        ),
      )
      .limit(1);

    if (!adultAthlete) {
      return null;
    }

    adultAthleteId = adultAthlete.id;
    adultAthleteUserId = adultAthlete.userId;
  }

  const [membership] = await db
    .insert(academyMemberships)
    .values({
      academyId: invitation.academyId,
      userId: user.id,
      role: invitation.role,
      status: "active",
      invitedByUserId: invitation.invitedByUserId,
      invitedAt: invitation.createdAt,
      acceptedAt: now,
    })
    .onConflictDoUpdate({
      target: [academyMemberships.academyId, academyMemberships.userId],
      set: {
        role: invitation.role,
        status: "active",
        acceptedAt: now,
        updatedAt: now,
      },
    })
    .returning();

  if (adultAthleteId) {
    const [linkedAthlete] = await db
      .update(athletes)
      .set({ userId: user.id, updatedAt: now })
      .where(
        and(
          eq(athletes.id, adultAthleteId),
          eq(athletes.academyId, invitation.academyId),
          isNull(athletes.userId),
        ),
      )
      .returning({ id: athletes.id });

    if (!linkedAthlete && adultAthleteUserId !== user.id) {
      const [currentAthlete] = await db
        .select({ userId: athletes.userId })
        .from(athletes)
        .where(
          and(
            eq(athletes.id, adultAthleteId),
            eq(athletes.academyId, invitation.academyId),
          ),
        )
        .limit(1);

      if (currentAthlete?.userId !== user.id) {
        await db
          .update(academyMemberships)
          .set({ status: "revoked", updatedAt: now })
          .where(eq(academyMemberships.id, membership.id));
        return null;
      }
    }
  }

  if (invitation.role === "guardian") {
    const [guardianProfile] = await db
      .insert(guardianProfiles)
      .values({
        academyId: invitation.academyId,
        userId: user.id,
        membershipId: membership.id,
      })
      .onConflictDoUpdate({
        target: [guardianProfiles.academyId, guardianProfiles.userId],
        set: { membershipId: membership.id },
      })
      .returning({ id: guardianProfiles.id });

    const guardianId = guardianProfile?.id;
    if (guardianId && invitation.athleteId) {
      await db
        .insert(guardianAthletes)
        .values({
          academyId: invitation.academyId,
          guardianProfileId: guardianId,
          athleteId: invitation.athleteId,
          isPrimary: false,
        })
        .onConflictDoUpdate({
          target: [guardianAthletes.academyId, guardianAthletes.guardianProfileId, guardianAthletes.athleteId],
          set: { isActive: true, unlinkedAt: null },
        });
    }
  }

  await db
    .insert(telegramBindings)
    .values({
      academyId: invitation.academyId,
      userId: user.id,
      telegramUserId: input.telegramUserId,
      chatId: input.chatId,
      isActive: true,
    })
    .onConflictDoUpdate({
      target: [telegramBindings.academyId, telegramBindings.userId],
      set: {
        telegramUserId: input.telegramUserId,
        chatId: input.chatId,
        isActive: true,
        lastSeenAt: now,
      },
    });

  await db
    .update(academyInvitations)
    .set({
      status: "accepted",
      acceptedByUserId: user.id,
      acceptedAt: now,
    })
    .where(
      and(
        eq(academyInvitations.id, invitation.id),
        eq(academyInvitations.status, "pending"),
      ),
    );

  return {
    academyId: invitation.academyId,
    academyName: academy?.displayName ?? "tu academia",
    role: invitation.role,
  };
}

export async function getTelegramAcademies(telegramUserId: string) {
  const db = getDb();

  return db
    .select({
      academyId: academies.id,
      displayName: academies.displayName,
      slug: academies.slug,
      userId: telegramBindings.userId,
      role: academyMemberships.role,
    })
    .from(telegramBindings)
    .innerJoin(
      academies,
      eq(academies.id, telegramBindings.academyId),
    )
    .innerJoin(
      academyMemberships,
      and(
        eq(academyMemberships.academyId, telegramBindings.academyId),
        eq(academyMemberships.userId, telegramBindings.userId),
        eq(academyMemberships.status, "active"),
      ),
    )
    .where(
      and(
        eq(telegramBindings.telegramUserId, telegramUserId),
        eq(telegramBindings.isActive, true),
        inArray(academies.status, ["trialing", "active"]),
        ne(academyMemberships.role, "coach"),
      ),
    );
}

/** Explains why a Telegram identity has no current access, without treating a blocked tenant as unlinked. */
export async function getTelegramAccessRestrictionMessage(
  telegramUserId: string,
  academyId?: string,
) {
  const db = getDb();
  const conditions = [
    eq(telegramBindings.telegramUserId, telegramUserId),
    ne(academyMemberships.role, "coach"),
  ];
  if (academyId) conditions.push(eq(telegramBindings.academyId, academyId));

  const records = await db
    .select({
      academyId: academies.id,
      academyName: academies.displayName,
      academyStatus: academies.status,
      membershipStatus: academyMemberships.status,
      bindingActive: telegramBindings.isActive,
      role: academyMemberships.role,
    })
    .from(telegramBindings)
    .innerJoin(academies, eq(academies.id, telegramBindings.academyId))
    .innerJoin(
      academyMemberships,
      and(
        eq(academyMemberships.academyId, telegramBindings.academyId),
        eq(academyMemberships.userId, telegramBindings.userId),
      ),
    )
    .where(and(...conditions));

  return formatTelegramAccessRestrictionMessage(records);
}

export async function getTelegramAccess(telegramUserId: string) {
  const db = getDb();
  const [platformMember] = await db
    .select({ role: platformMembers.role })
    .from(platformMembers)
    .innerJoin(users, eq(users.id, platformMembers.userId))
    .where(
      and(
        eq(users.telegramUserId, telegramUserId),
        eq(platformMembers.isActive, true),
      ),
    )
    .limit(1);

  return {
    platformRole: platformMember?.role ?? null,
    academies: await getTelegramAcademies(telegramUserId),
  };
}

export async function getGuardianChildren(telegramUserId: string, academyId: string) {
  const db = getDb();

  const children = await db
    .select({
      academyId: guardianProfiles.academyId,
      guardianProfileId: guardianProfiles.id,
      athleteId: athletes.id,
      firstName: athletes.firstName,
      lastName: athletes.lastName,
      isPrimary: guardianAthletes.isPrimary,
      sportStatus: athleteSportStatusSql(),
    })
    .from(telegramBindings)
    .innerJoin(academies, eq(academies.id, telegramBindings.academyId))
    .innerJoin(
      guardianProfiles,
      and(
        eq(guardianProfiles.userId, telegramBindings.userId),
        eq(guardianProfiles.academyId, academyId),
      ),
    )
    .innerJoin(
      academyMemberships,
      and(
        eq(academyMemberships.academyId, guardianProfiles.academyId),
        eq(academyMemberships.id, guardianProfiles.membershipId),
        eq(academyMemberships.status, "active"),
        eq(academyMemberships.role, "guardian"),
      ),
    )
    .innerJoin(
      guardianAthletes,
      eq(guardianAthletes.guardianProfileId, guardianProfiles.id),
    )
    .innerJoin(
      athletes,
      and(
        eq(athletes.id, guardianAthletes.athleteId),
        eq(athletes.academyId, academyId),
      ),
    )
    .where(
      and(
        eq(telegramBindings.telegramUserId, telegramUserId),
        eq(telegramBindings.academyId, academyId),
        eq(telegramBindings.isActive, true),
        eq(guardianAthletes.academyId, academyId),
        eq(guardianAthletes.isActive, true),
        inArray(academies.status, ["trialing", "active"]),
      ),
    );

  return children.map((child) => ({ ...child, isSelf: false as const }));
}

export type TelegramPaymentAthlete = {
  academyId: string;
  guardianProfileId: string | null;
  athleteId: string;
  firstName: string;
  lastName: string;
  isPrimary: boolean;
  isSelf: boolean;
  sportStatus: SportStatus;
  outstandingCharges: Array<{ billingPeriod: string; balance: number; dueDate: string }>;
};

export type TelegramAuthorizedAthlete = Omit<TelegramPaymentAthlete, "outstandingCharges">;

/** Returns the adult athlete's own profile when the academy membership is `athlete`. */
export async function getTelegramAthlete(telegramUserId: string, academyId: string) {
  const db = getDb();
  const [athlete] = await db
    .select({
      academyId: athletes.academyId,
      athleteId: athletes.id,
      firstName: athletes.firstName,
      lastName: athletes.lastName,
      role: academyMemberships.role,
      sportStatus: athleteSportStatusSql(),
    })
    .from(telegramBindings)
    .innerJoin(academies, eq(academies.id, telegramBindings.academyId))
    .innerJoin(
      academyMemberships,
      and(
        eq(academyMemberships.academyId, telegramBindings.academyId),
        eq(academyMemberships.userId, telegramBindings.userId),
        eq(academyMemberships.status, "active"),
      ),
    )
    .innerJoin(
      athletes,
      and(
        eq(athletes.academyId, academyId),
        eq(athletes.userId, telegramBindings.userId),
      ),
    )
    .where(
      and(
        eq(telegramBindings.telegramUserId, telegramUserId),
        eq(telegramBindings.academyId, academyId),
        eq(telegramBindings.isActive, true),
        eq(academyMemberships.role, "athlete"),
        inArray(academies.status, ["trialing", "active"]),
      ),
    )
    .limit(1);

  return athlete
    ? {
        academyId: athlete.academyId,
        guardianProfileId: null,
        athleteId: athlete.athleteId,
        firstName: athlete.firstName,
        lastName: athlete.lastName,
        isPrimary: true,
        isSelf: true,
        sportStatus: athlete.sportStatus,
      }
    : null;
}

export async function getTelegramPaymentAthletes(
  telegramUserId: string,
  academyId: string,
): Promise<TelegramPaymentAthlete[]> {
  const profiles = await getTelegramAuthorizedAthletes(telegramUserId, academyId);
  if (profiles.length === 0) return [];

  const db = getDb();
  const rows = await db
    .select({
      athleteId: billingCharges.athleteId,
      billingPeriod: billingCharges.billingPeriod,
      dueDate: billingCharges.dueDate,
      amount: billingCharges.amount,
      paidAmount: billingCharges.paidAmount,
    })
    .from(billingCharges)
    .where(and(
      eq(billingCharges.academyId, academyId),
      inArray(billingCharges.athleteId, profiles.map((profile) => profile.athleteId)),
      ne(billingCharges.status, "paid"),
      ne(billingCharges.status, "waived"),
      ne(billingCharges.status, "cancelled"),
    ))
    .orderBy(desc(billingCharges.billingPeriod));

  const chargesByAthlete = new Map<string, TelegramPaymentAthlete["outstandingCharges"]>();
  for (const row of rows) {
    const balance = Math.max(0, Number(row.amount) - Number(row.paidAmount));
    if (balance <= 0) continue;
    const current = chargesByAthlete.get(row.athleteId) ?? [];
    current.push({ billingPeriod: row.billingPeriod, balance, dueDate: row.dueDate });
    chargesByAthlete.set(row.athleteId, current);
  }

  return profiles.flatMap((profile) => {
    const outstandingCharges = chargesByAthlete.get(profile.athleteId);
    return outstandingCharges?.length ? [{ ...profile, outstandingCharges }] : [];
  });
}

export async function getTelegramAuthorizedAthletes(
  telegramUserId: string,
  academyId: string,
): Promise<TelegramAuthorizedAthlete[]> {
  const [children, self] = await Promise.all([
    getGuardianChildren(telegramUserId, academyId),
    getTelegramAthlete(telegramUserId, academyId),
  ]);

  return [
    ...children,
    ...(self && !children.some((child) => child.athleteId === self.athleteId) ? [self] : []),
  ];
}

export async function getTelegramUpcomingSessions(telegramUserId: string, academyId: string, athleteId?: string) {
  const db = getDb();
  const authorizedAthletes = await getTelegramAuthorizedAthletes(telegramUserId, academyId);
  const athleteIds = authorizedAthletes
    .filter((athlete) => !athleteId || athlete.athleteId === athleteId)
    .map((athlete) => athlete.athleteId);

  if (athleteIds.length === 0) {
    return [];
  }

  const today = new Date().toISOString().slice(0, 10);
  return db
    .selectDistinct({
      id: trainingSessions.id,
      scheduleId: trainingSessions.scheduleId,
      sessionDate: trainingSessions.sessionDate,
      startTime: trainingSessions.startTime,
      endTime: trainingSessions.endTime,
      location: trainingSessions.location,
      status: trainingSessions.status,
      exceptionType: scheduleExceptions.type,
      replacementDate: scheduleExceptions.replacementDate,
      groupName: trainingGroups.name,
      category: trainingGroups.category,
    })
    .from(trainingSessions)
    .innerJoin(
      trainingGroups,
      and(
        eq(trainingGroups.id, trainingSessions.groupId),
        eq(trainingGroups.academyId, academyId),
      ),
    )
    .innerJoin(
      enrollments,
      and(
        eq(enrollments.academyId, academyId),
        eq(enrollments.groupId, trainingSessions.groupId),
        eq(enrollments.status, "active"),
        inArray(enrollments.athleteId, athleteIds),
      ),
    )
    .innerJoin(athletes, and(eq(athletes.id, enrollments.athleteId), eq(athletes.academyId, academyId), eq(athletes.isActive, true)))
    .leftJoin(
      scheduleExceptions,
      and(
        eq(scheduleExceptions.academyId, academyId),
        eq(scheduleExceptions.scheduleId, trainingSessions.scheduleId),
        eq(scheduleExceptions.exceptionDate, trainingSessions.sessionDate),
      ),
    )
    .where(
      and(
        eq(trainingSessions.academyId, academyId),
        gte(trainingSessions.sessionDate, today),
      ),
    )
    .orderBy(asc(trainingSessions.sessionDate), asc(trainingSessions.startTime))
    .limit(30)
    .then((rows) => rows.map((row) => ({
      ...row,
      status: row.exceptionType === "rescheduled" ? "rescheduled" as const : row.status,
      rescheduledTo: row.exceptionType === "rescheduled" ? row.replacementDate : null,
    })));
}

export async function getTelegramPortalSnapshot(telegramUserId: string) {
  const db = getDb();
  const [user] = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      phone: users.phone,
      locale: users.locale,
    })
    .from(users)
    .where(eq(users.telegramUserId, telegramUserId))
    .limit(1);
  const academiesForUser = await getTelegramAcademies(telegramUserId);
  const academiesWithChildren = await Promise.all(
    academiesForUser.map(async (academy) => {
      const [children, self] = await Promise.all([
        getGuardianChildren(telegramUserId, academy.academyId),
        getTelegramAthlete(telegramUserId, academy.academyId),
      ]);
      const authorizedAthletes: TelegramAuthorizedAthlete[] = [
        ...children,
        ...(self && !children.some((child) => child.athleteId === self.athleteId) ? [self] : []),
      ];
      const athleteIds = authorizedAthletes.map((athlete) => athlete.athleteId);
      const [sessionsByAthlete, charges, payments, attendanceRows] = athleteIds.length
        ? await Promise.all([
            Promise.all(authorizedAthletes.map(async (athlete) => [athlete.athleteId, await getTelegramUpcomingSessions(telegramUserId, academy.academyId, athlete.athleteId)] as const)),
            db
              .select({
                id: billingCharges.id,
                athleteId: billingCharges.athleteId,
                billingPeriod: billingCharges.billingPeriod,
                dueDate: billingCharges.dueDate,
                amount: billingCharges.amount,
                paidAmount: billingCharges.paidAmount,
                status: billingCharges.status,
              })
              .from(billingCharges)
              .where(and(eq(billingCharges.academyId, academy.academyId), inArray(billingCharges.athleteId, athleteIds)))
              .orderBy(desc(billingCharges.billingPeriod)),
            db
              .select({
                id: paymentReceipts.id,
                athleteId: paymentReceipts.athleteId,
                billingPeriod: paymentReceipts.billingPeriod,
                amount: paymentReceipts.declaredAmount,
                status: paymentReceipts.status,
                submittedAt: paymentReceipts.submittedAt,
                operationNumber: paymentReceipts.operationNumber,
              })
              .from(paymentReceipts)
              .where(and(eq(paymentReceipts.academyId, academy.academyId), inArray(paymentReceipts.athleteId, athleteIds)))
              .orderBy(desc(paymentReceipts.submittedAt)),
            db
              .select({
                sessionId: attendance.sessionId,
                athleteId: attendance.athleteId,
                status: attendance.status,
                markedAt: attendance.markedAt,
              })
              .from(attendance)
              .where(and(eq(attendance.academyId, academy.academyId), inArray(attendance.athleteId, athleteIds)))
              .orderBy(desc(attendance.markedAt)),
          ])
        : [[], [], [], []] as const;
      const sessionsByAthleteMap = Object.fromEntries(sessionsByAthlete);
      const sessions = [...new Map(Object.values(sessionsByAthleteMap).flat().map((session) => [session.id, session])).values()];

      return {
        academyId: academy.academyId,
        displayName: academy.displayName,
        slug: academy.slug,
        role: academy.role,
        children,
        self,
        sessions,
        sessionsByAthlete: sessionsByAthleteMap,
        attendance: attendanceRows,
        charges,
        payments,
      };
    }),
  );

  return {
    user: user ?? null,
    academies: academiesWithChildren,
  };
}

export async function getAcademyMonthlyFee(academyId: string) {
  const db = getDb();
  const [settings] = await db
    .select({ defaultMonthlyFee: academySettings.defaultMonthlyFee })
    .from(academySettings)
    .where(eq(academySettings.academyId, academyId))
    .limit(1);

  return settings?.defaultMonthlyFee ?? "180";
}

export async function getActiveTelegramFlow(input: {
  telegramUserId: string;
  chatId: string;
}) {
  const db = getDb();
  const now = new Date();
  const [flow] = await db
    .select()
    .from(telegramFlowSessions)
    .where(
      and(
        eq(telegramFlowSessions.telegramUserId, input.telegramUserId),
        eq(telegramFlowSessions.chatId, input.chatId),
        eq(telegramFlowSessions.status, "active"),
        gt(telegramFlowSessions.expiresAt, now),
      ),
    )
    .orderBy(desc(telegramFlowSessions.createdAt))
    .limit(1);

  return flow;
}

export async function startPaymentFlow(input: {
  telegramUserId: string;
  chatId: string;
  userId?: string;
  academyId?: string;
  guardianProfileId?: string;
  athleteId?: string;
}) {
  const db = getDb();
  const now = new Date();

  await db
    .update(telegramFlowSessions)
    .set({
      status: "cancelled",
      completedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(telegramFlowSessions.telegramUserId, input.telegramUserId),
        eq(telegramFlowSessions.chatId, input.chatId),
        eq(telegramFlowSessions.status, "active"),
      ),
    );

  const [flow] = await db
    .insert(telegramFlowSessions)
    .values({
      telegramUserId: input.telegramUserId,
      chatId: input.chatId,
      userId: input.userId,
      academyId: input.academyId,
      guardianProfileId: input.guardianProfileId,
      athleteId: input.athleteId,
      step: input.athleteId ? "select_payment_method" : "select_athlete",
      expiresAt: new Date(now.getTime() + FLOW_TTL_MS),
    })
    .returning();

  return flow;
}

export async function updateTelegramFlow(
  flowId: string,
  values: Partial<typeof telegramFlowSessions.$inferInsert>,
) {
  const db = getDb();
  const [flow] = await db
    .update(telegramFlowSessions)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(telegramFlowSessions.id, flowId))
    .returning();

  return flow;
}

export async function finishTelegramFlow(flowId: string, status: "completed" | "cancelled" | "expired") {
  const db = getDb();
  const [flow] = await db
    .update(telegramFlowSessions)
    .set({
      status,
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(telegramFlowSessions.id, flowId))
    .returning();

  return flow;
}
