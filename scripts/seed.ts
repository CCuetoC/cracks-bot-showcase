import { and, eq, inArray } from "drizzle-orm";
import { config } from "dotenv";
import { createHash } from "node:crypto";
import { getDb } from "@/db";
import {
  academyInvitations,
  academyMemberships,
  academySettings,
  academySubscriptions,
  academies,
  athletes,
  billingCharges,
  enrollments,
  platformMembers,
  trainingGroups,
  users,
} from "@/db/schema";

config({ path: ".env.local" });
config();

const db = getDb();
const academySlug = process.env.SEED_ACADEMY_SLUG ?? "demo-academy";
const ownerEmail = (process.env.SEED_OWNER_EMAIL ?? "academy-owner@example.com").toLowerCase();
const billingPeriod = new Date().toISOString().slice(0, 7);

function invitationToken(seed: string) {
  return `seed-${createHash("sha256").update(seed).digest("hex").slice(0, 32)}`;
}

async function upsertUser(email: string, fullName: string) {
  const [user] = await db
    .insert(users)
    .values({ email, fullName, status: "active" })
    .onConflictDoUpdate({
      target: users.email,
      set: { fullName, status: "active", updatedAt: new Date() },
    })
    .returning();

  if (!user) throw new Error(`No se pudo crear el usuario seed ${email}.`);
  return user;
}

async function upsertInvitation(input: {
  academyId: string;
  role: "finance" | "guardian" | "athlete";
  email: string | null;
  athleteId?: string;
  seed: string;
  invitedByUserId: string;
}) {
  const token = invitationToken(input.seed);
  const [invitation] = await db
    .insert(academyInvitations)
    .values({
      academyId: input.academyId,
      role: input.role,
      email: input.email,
      athleteId: input.athleteId,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      invitedByUserId: input.invitedByUserId,
      expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    })
    .onConflictDoUpdate({
      target: academyInvitations.tokenHash,
      set: {
        email: input.email,
        athleteId: input.athleteId,
        status: "pending",
        expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
      },
    })
    .returning({ id: academyInvitations.id, tokenHash: academyInvitations.tokenHash });

  return { ...invitation, token };
}

async function main() {
  const owner = await upsertUser(ownerEmail, "Academy Owner Seed");
  const platformOwnerEmail = process.env.PLATFORM_OWNER_EMAIL?.toLowerCase();
  if (platformOwnerEmail && platformOwnerEmail === ownerEmail) {
    await db
      .insert(platformMembers)
      .values({ userId: owner.id, role: "platform_owner", isActive: true })
      .onConflictDoUpdate({
        target: platformMembers.userId,
        set: { role: "platform_owner", isActive: true, updatedAt: new Date() },
      });
  }

  const [academy] = await db
    .insert(academies)
    .values({
      legalName: "Academia Demo de Formación",
      displayName: "Academia Demo",
      slug: academySlug,
      status: "trialing",
      timezone: "America/Lima",
      currency: "PEN",
      contactEmail: ownerEmail,
      createdByUserId: owner.id,
    })
    .onConflictDoUpdate({
      target: academies.slug,
      set: {
        legalName: "Academia Demo de Formación",
        displayName: "Academia Demo",
        status: "trialing",
        contactEmail: ownerEmail,
        updatedAt: new Date(),
      },
    })
    .returning();

  if (!academy) throw new Error("No se pudo crear la academia seed.");

  await db
    .insert(academySettings)
    .values({
      academyId: academy.id,
      defaultMonthlyFee: "180",
      billingDay: 5,
      yapeDisplayName: "Academia Demo",
      yapePhone: "999999999",
      plinDisplayName: "Academia Demo",
      plinPhone: "999999999",
    })
    .onConflictDoUpdate({
      target: academySettings.academyId,
      set: { defaultMonthlyFee: "180", billingDay: 5, updatedAt: new Date() },
    });

  await db
    .insert(academySubscriptions)
    .values({
      academyId: academy.id,
      plan: "starter",
      status: "trialing",
      monthlyPrice: "0",
      trialEndsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    })
    .onConflictDoUpdate({
      target: academySubscriptions.academyId,
      set: { plan: "starter", status: "trialing", updatedAt: new Date() },
    });

  await db
    .insert(academyMemberships)
    .values({
      academyId: academy.id,
      userId: owner.id,
      role: "academy_owner",
      status: "active",
      acceptedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [academyMemberships.academyId, academyMemberships.userId],
      set: { role: "academy_owner", status: "active", updatedAt: new Date() },
    });

  const [group] = await db
    .insert(trainingGroups)
    .values({
      academyId: academy.id,
      name: "Grupo Demo",
      category: "Formación",
      monthlyFee: "180",
      isActive: true,
    })
    .onConflictDoUpdate({
      target: [trainingGroups.academyId, trainingGroups.name],
      set: { category: "Formación", monthlyFee: "180", isActive: true },
    })
    .returning();

  if (!group) throw new Error("No se pudo crear el grupo seed.");

  const athleteInputs = [
    { firstName: "Mateo", lastName: "Cárdenas", documentNumber: "SEED-MINOR-001", birthDate: "2013-05-14" },
    { firstName: "Lucía", lastName: "Cárdenas", documentNumber: "SEED-MINOR-002", birthDate: "2015-08-20" },
    { firstName: "Alex", lastName: "Cárdenas", documentNumber: "SEED-ADULT-001", birthDate: "1995-04-11" },
  ];

  const athletesByDocument = new Map<string, string>();
  for (const input of athleteInputs) {
    const [athlete] = await db
      .insert(athletes)
      .values({ ...input, academyId: academy.id, createdByUserId: owner.id, isActive: true })
      .onConflictDoUpdate({
        target: [athletes.academyId, athletes.documentNumber],
        set: {
          firstName: input.firstName,
          lastName: input.lastName,
          birthDate: input.birthDate,
          isActive: true,
          updatedAt: new Date(),
        },
      })
      .returning();

    if (!athlete) throw new Error(`No se pudo crear el atleta ${input.documentNumber}.`);
    athletesByDocument.set(input.documentNumber, athlete.id);

    const [existingEnrollment] = await db
      .select({ id: enrollments.id })
      .from(enrollments)
      .where(and(
        eq(enrollments.academyId, academy.id),
        eq(enrollments.athleteId, athlete.id),
        eq(enrollments.groupId, group.id),
        inArray(enrollments.status, ["active", "paused"]),
      ))
      .limit(1);
    if (existingEnrollment) {
      await db
        .update(enrollments)
        .set({ monthlyFee: "180", status: "active", pausedAt: null, endedAt: null })
        .where(eq(enrollments.id, existingEnrollment.id));
    } else {
      await db.insert(enrollments).values({
        academyId: academy.id,
        athleteId: athlete.id,
        groupId: group.id,
        monthlyFee: "180",
        status: "active",
      });
    }

    await db
      .insert(billingCharges)
      .values({
        academyId: academy.id,
        athleteId: athlete.id,
        billingPeriod,
        dueDate: `${billingPeriod}-05`,
        amount: "180",
        currency: "PEN",
        status: "pending",
        createdByUserId: owner.id,
      })
      .onConflictDoUpdate({
        target: [billingCharges.academyId, billingCharges.athleteId, billingCharges.billingPeriod],
        set: { amount: "180", dueDate: `${billingPeriod}-05`, updatedAt: new Date() },
      });
  }

  const minorOne = athletesByDocument.get("SEED-MINOR-001");
  const minorTwo = athletesByDocument.get("SEED-MINOR-002");
  const adult = athletesByDocument.get("SEED-ADULT-001");
  if (!minorOne || !minorTwo || !adult) throw new Error("Faltan atletas seed.");

  const guardianOne = await upsertInvitation({
    academyId: academy.id,
    role: "guardian",
    email: null,
    athleteId: minorOne,
    seed: `${academySlug}:guardian:minor-one`,
    invitedByUserId: owner.id,
  });
  const guardianTwo = await upsertInvitation({
    academyId: academy.id,
    role: "guardian",
    email: null,
    athleteId: minorTwo,
    seed: `${academySlug}:guardian:minor-two`,
    invitedByUserId: owner.id,
  });
  const athleteInvitation = await upsertInvitation({
    academyId: academy.id,
    role: "athlete",
    email: null,
    athleteId: adult,
    seed: `${academySlug}:athlete:adult`,
    invitedByUserId: owner.id,
  });
  await upsertInvitation({
    academyId: academy.id,
    role: "finance",
    email: `finance+${academySlug}@example.com`,
    seed: `${academySlug}:finance`,
    invitedByUserId: owner.id,
  });

  const botUsername = process.env.TELEGRAM_BOT_USERNAME?.replace(/^@/, "");
  const seedTokens = [guardianOne, guardianTwo, athleteInvitation].map((item) => item?.token).filter(Boolean);
  console.log(JSON.stringify({
    academyId: academy.id,
    academySlug,
    ownerUserId: owner.id,
    billingPeriod,
    telegramStartLinks: botUsername ? seedTokens.map((token) => `https://t.me/${botUsername}?start=${token}`) : seedTokens,
  }, null, 2));
}

main().catch((error) => {
  console.error("Seed failed", error);
  process.exitCode = 1;
});
