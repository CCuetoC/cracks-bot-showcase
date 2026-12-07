import { asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { getAcademyStatusChange } from "@/lib/platform/audit-events";
import {
  academies,
  academyMemberships,
  academySubscriptions,
  athletes,
  auditLogs,
  paymentReceipts,
  users,
} from "@/db/schema";

export type PlatformAcademyRow = {
  id: string;
  legalName: string;
  displayName: string;
  slug: string;
  status: string;
  timezone: string;
  currency: string;
  contactEmail: string | null;
  contactPhone: string | null;
  createdAt: string;
  plan: string;
  subscriptionStatus: string;
  trialEndsAt: string | null;
  memberCount: number;
  athleteCount: number;
};

export async function getPlatformAcademies(): Promise<PlatformAcademyRow[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: academies.id,
      legalName: academies.legalName,
      displayName: academies.displayName,
      slug: academies.slug,
      status: academies.status,
      timezone: academies.timezone,
      currency: academies.currency,
      contactEmail: academies.contactEmail,
      contactPhone: academies.contactPhone,
      createdAt: academies.createdAt,
      plan: academySubscriptions.plan,
      subscriptionStatus: academySubscriptions.status,
      trialEndsAt: academySubscriptions.trialEndsAt,
    })
    .from(academies)
    .leftJoin(academySubscriptions, eq(academySubscriptions.academyId, academies.id))
    .orderBy(asc(academies.displayName));

  return Promise.all(rows.map(async (academy) => {
    const [[memberCount], [athleteCount]] = await Promise.all([
      db.select({ value: count() }).from(academyMemberships).where(eq(academyMemberships.academyId, academy.id)),
      db.select({ value: count() }).from(athletes).where(eq(athletes.academyId, academy.id)),
    ]);
    return {
      ...academy,
      createdAt: academy.createdAt.toISOString(),
      plan: academy.plan ?? "starter",
      subscriptionStatus: academy.subscriptionStatus ?? "unconfigured",
      trialEndsAt: academy.trialEndsAt?.toISOString() ?? null,
      memberCount: Number(memberCount?.value ?? 0),
      athleteCount: Number(athleteCount?.value ?? 0),
    };
  }));
}

export async function getPlatformSummary() {
  const db = getDb();
  const [academyCounts, userCounts, paymentTotals, aiTotals] = await Promise.all([
    db.select({ total: count(), active: sql<number>`count(*) filter (where ${academies.status} = 'active')` }).from(academies),
    db.select({ total: count() }).from(users),
    db.select({ total: sql<string>`coalesce(sum(${paymentReceipts.extractedAmount}), 0)` }).from(paymentReceipts).where(eq(paymentReceipts.status, "verified")),
    db.select({ total: count(), confident: sql<number>`count(*) filter (where ${paymentReceipts.aiConfidence} >= 0.8)` }).from(paymentReceipts).where(inArray(paymentReceipts.verificationSource, ["gemini", "consensus"])),
  ]);
  const [academiesResult] = academyCounts;
  const [usersResult] = userCounts;
  const [paymentsResult] = paymentTotals;
  const [aiResult] = aiTotals;
  const aiTotal = Number(aiResult?.total ?? 0);
  return {
    academies: Number(academiesResult?.total ?? 0),
    activeAcademies: Number(academiesResult?.active ?? 0),
    users: Number(usersResult?.total ?? 0),
    reconciledVolume: Number(paymentsResult?.total ?? 0),
    aiAccuracy: aiTotal === 0 ? null : Number(((Number(aiResult?.confident ?? 0) / aiTotal) * 100).toFixed(1)),
    aiReceipts: aiTotal,
  };
}

export async function getPlatformAcademyMembers(academyId: string) {
  return getDb()
    .select({
      id: academyMemberships.id,
      userId: users.id,
      fullName: users.fullName,
      email: users.email,
      role: academyMemberships.role,
      status: academyMemberships.status,
      acceptedAt: academyMemberships.acceptedAt,
    })
    .from(academyMemberships)
    .innerJoin(users, eq(users.id, academyMemberships.userId))
    .where(eq(academyMemberships.academyId, academyId))
    .orderBy(asc(users.fullName));
}

export async function getPlatformAudit(limit = 30) {
  const rows = await getDb()
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      entityType: auditLogs.entityType,
      entityId: auditLogs.entityId,
      academyId: auditLogs.academyId,
      actor: users.fullName,
      createdAt: auditLogs.createdAt,
      metadata: auditLogs.metadata,
    })
    .from(auditLogs)
    .leftJoin(users, eq(users.id, auditLogs.actorUserId))
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit);

  return rows.map(({ metadata, ...event }) => ({
    ...event,
    academyStatus: getAcademyStatusChange(metadata, event.action, event.entityType),
  }));
}
