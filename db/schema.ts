import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  decimal,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

/** Global roles: these users operate the Cracks-Bot SaaS control plane. */
export const platformRoleEnum = pgEnum("platform_role", [
  "platform_owner",
  "platform_admin",
  "platform_support",
]);

/** Tenant roles: one user can have a different role in each academy. */
export const academyRoleEnum = pgEnum("academy_role", [
  "academy_owner",
  "academy_admin",
  "finance",
  "coach",
  "guardian",
  "athlete",
  "viewer",
]);

export const userStatusEnum = pgEnum("user_status", ["active", "inactive", "blocked"]);

export const authProviderEnum = pgEnum("auth_provider", ["google", "email"]);

export const authTokenPurposeEnum = pgEnum("auth_token_purpose", [
  "email_verification",
  "passwordless_login",
  "account_recovery",
]);

export const academyStatusEnum = pgEnum("academy_status", [
  "trialing",
  "active",
  "suspended",
  "archived",
]);

export const membershipStatusEnum = pgEnum("membership_status", [
  "invited",
  "active",
  "suspended",
  "revoked",
]);

export const invitationStatusEnum = pgEnum("invitation_status", [
  "pending",
  "accepted",
  "expired",
  "revoked",
]);

export const subscriptionPlanEnum = pgEnum("subscription_plan", [
  "starter",
  "growth",
  "pro",
  "enterprise",
]);

export const subscriptionStatusEnum = pgEnum("subscription_status", [
  "trialing",
  "active",
  "past_due",
  "paused",
  "canceled",
]);

export const attendanceStatusEnum = pgEnum("attendance_status", [
  "present",
  "absent",
  "late",
  "excused",
  "pending",
]);

export const sessionStatusEnum = pgEnum("session_status", [
  "scheduled",
  "completed",
  "cancelled",
]);

export const scheduleExceptionTypeEnum = pgEnum("schedule_exception_type", [
  "cancelled",
  "rescheduled",
]);

export const paymentMethodEnum = pgEnum("payment_method", ["yape", "plin"]);

export const paymentStatusEnum = pgEnum("payment_status", [
  "pending_review",
  "verified",
  "rejected",
  "needs_review",
]);

export const billingChargeStatusEnum = pgEnum("billing_charge_status", [
  "pending",
  "partial",
  "paid",
  "overdue",
  "waived",
  "cancelled",
]);

export const enrollmentStatusEnum = pgEnum("enrollment_status", [
  "active",
  "paused",
  "ended",
]);

export const storageProviderEnum = pgEnum("storage_provider", [
  "telegram",
  "neon_object_storage",
  "vercel_blob",
]);

export const notificationTypeEnum = pgEnum("notification_type", [
  "payment_submitted",
  "payment_verified",
  "payment_rejected",
  "debt_reminder",
  "attendance_summary",
  "system",
]);

export const verificationSourceEnum = pgEnum("verification_source", [
  "gemini",
  "consensus",
  "manual",
]);

export const auditScopeEnum = pgEnum("audit_scope", ["platform", "academy"]);

export const telegramFlowTypeEnum = pgEnum("telegram_flow_type", ["payment_submission"]);

export const telegramFlowStepEnum = pgEnum("telegram_flow_step", [
  "select_academy",
  "select_athlete",
  "select_billing_period",
  "select_payment_method",
  "select_amount",
  "awaiting_voucher",
  "confirming_voucher",
]);

export const telegramFlowStatusEnum = pgEnum("telegram_flow_status", [
  "active",
  "completed",
  "cancelled",
  "expired",
]);

/** Global identity. No academy_id here: the same person may belong to many tenants. */
export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    fullName: varchar("full_name", { length: 160 }).notNull(),
    email: varchar("email", { length: 255 }),
    phone: varchar("phone", { length: 32 }),
    /** Stable identity issued by Neon Auth; domain users remain in this table. */
    neonAuthUserId: varchar("neon_auth_user_id", { length: 255 }),
    telegramUserId: varchar("telegram_user_id", { length: 64 }),
    status: userStatusEnum("status").notNull().default("active"),
    locale: varchar("locale", { length: 12 }).notNull().default("es-PE"),
    timezone: varchar("timezone", { length: 64 }).notNull().default("America/Lima"),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    emailUnique: uniqueIndex("users_email_unique").on(table.email),
    neonAuthUserUnique: uniqueIndex("users_neon_auth_user_unique").on(table.neonAuthUserId),
    telegramUnique: uniqueIndex("users_telegram_unique").on(table.telegramUserId),
  }),
);

/** Provider identities for Google OAuth and passwordless email login. */
export const authIdentities = pgTable(
  "auth_identities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: authProviderEnum("provider").notNull(),
    providerAccountId: varchar("provider_account_id", { length: 255 }).notNull(),
    providerEmail: varchar("provider_email", { length: 255 }),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    providerAccountUnique: unique("auth_identities_provider_account_unique").on(
      table.provider,
      table.providerAccountId,
    ),
    userProviderUnique: unique("auth_identities_user_provider_unique").on(
      table.userId,
      table.provider,
    ),
  }),
);

export const authSessions = pgTable(
  "auth_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 128 }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ipHash: varchar("ip_hash", { length: 128 }),
    userAgent: varchar("user_agent", { length: 512 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    tokenUnique: uniqueIndex("auth_sessions_token_unique").on(table.tokenHash),
    userExpiryIdx: index("auth_sessions_user_expiry_idx").on(table.userId, table.expiresAt),
  }),
);

export const authVerificationTokens = pgTable(
  "auth_verification_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    email: varchar("email", { length: 255 }).notNull(),
    tokenHash: varchar("token_hash", { length: 128 }).notNull(),
    purpose: authTokenPurposeEnum("purpose").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    tokenUnique: uniqueIndex("auth_verification_tokens_token_unique").on(table.tokenHash),
    emailPurposeIdx: index("auth_verification_tokens_email_purpose_idx").on(
      table.email,
      table.purpose,
      table.expiresAt,
    ),
  }),
);

/** Your own SaaS role and dashboard live here, outside academy membership. */
export const platformMembers = pgTable(
  "platform_members",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    role: platformRoleEnum("role").notNull().default("platform_support"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    roleIdx: index("platform_members_role_idx").on(table.role),
  }),
);

/** The B2B tenant: one academy/customer account. */
export const academies = pgTable(
  "academies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    legalName: varchar("legal_name", { length: 180 }).notNull(),
    displayName: varchar("display_name", { length: 120 }).notNull(),
    slug: varchar("slug", { length: 80 }).notNull(),
    status: academyStatusEnum("status").notNull().default("trialing"),
    timezone: varchar("timezone", { length: 64 }).notNull().default("America/Lima"),
    currency: varchar("currency", { length: 3 }).notNull().default("PEN"),
    contactEmail: varchar("contact_email", { length: 255 }),
    contactPhone: varchar("contact_phone", { length: 32 }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    slugUnique: uniqueIndex("academies_slug_unique").on(table.slug),
    statusIdx: index("academies_status_idx").on(table.status),
  }),
);

export const academySubscriptions = pgTable(
  "academy_subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    academyId: uuid("academy_id")
      .notNull()
      .references(() => academies.id, { onDelete: "cascade" }),
    plan: subscriptionPlanEnum("plan").notNull().default("starter"),
    status: subscriptionStatusEnum("status").notNull().default("trialing"),
    monthlyPrice: decimal("monthly_price", { precision: 10, scale: 2 }).notNull().default("0"),
    maxAthletes: integer("max_athletes").notNull().default(100),
    providerCustomerId: varchar("provider_customer_id", { length: 120 }),
    providerSubscriptionId: varchar("provider_subscription_id", { length: 120 }),
    trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
    currentPeriodEndsAt: timestamp("current_period_ends_at", { withTimezone: true }),
    canceledAt: timestamp("canceled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    academyUnique: uniqueIndex("academy_subscriptions_academy_unique").on(table.academyId),
    providerSubscriptionUnique: uniqueIndex("academy_subscriptions_provider_unique").on(
      table.providerSubscriptionId,
    ),
  }),
);

export const academySettings = pgTable("academy_settings", {
  academyId: uuid("academy_id")
    .primaryKey()
    .references(() => academies.id, { onDelete: "cascade" }),
  defaultMonthlyFee: decimal("default_monthly_fee", { precision: 10, scale: 2 })
    .notNull()
    .default("180"),
  billingDay: integer("billing_day").notNull().default(5),
  yapeDisplayName: varchar("yape_display_name", { length: 120 }),
  yapePhone: varchar("yape_phone", { length: 32 }),
  plinDisplayName: varchar("plin_display_name", { length: 120 }),
  plinPhone: varchar("plin_phone", { length: 32 }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Private voucher and document metadata; the binary belongs in object storage. */
export const fileAssets = pgTable(
  "file_assets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    academyId: uuid("academy_id")
      .notNull()
      .references(() => academies.id, { onDelete: "cascade" }),
    uploadedByUserId: uuid("uploaded_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    provider: storageProviderEnum("provider").notNull(),
    objectKey: text("object_key").notNull(),
    originalFilename: varchar("original_filename", { length: 255 }),
    mimeType: varchar("mime_type", { length: 100 }).notNull(),
    byteSize: integer("byte_size"),
    sha256: varchar("sha256", { length: 64 }),
    isPrivate: boolean("is_private").notNull().default(true),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    providerObjectUnique: unique("file_assets_provider_object_unique").on(
      table.provider,
      table.objectKey,
    ),
    academyCreatedIdx: index("file_assets_academy_created_idx").on(
      table.academyId,
      table.createdAt,
    ),
    academyIdUnique: unique("file_assets_academy_id_unique").on(table.academyId, table.id),
  }),
);

/** Tenant access: the same user can be admin in one academy and guardian in another. */
export const academyMemberships = pgTable(
  "academy_memberships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    academyId: uuid("academy_id")
      .notNull()
      .references(() => academies.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: academyRoleEnum("role").notNull(),
    status: membershipStatusEnum("status").notNull().default("active"),
    invitedByUserId: uuid("invited_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    invitedAt: timestamp("invited_at", { withTimezone: true }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    academyUserUnique: unique("academy_memberships_academy_user_unique").on(
      table.academyId,
      table.userId,
    ),
    academyIdUnique: unique("academy_memberships_academy_id_unique").on(
      table.academyId,
      table.id,
    ),
    academyRoleIdx: index("academy_memberships_academy_role_idx").on(
      table.academyId,
      table.role,
      table.status,
    ),
    userIdx: index("academy_memberships_user_idx").on(table.userId, table.status),
  }),
);

export const academyInvitations = pgTable(
  "academy_invitations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    academyId: uuid("academy_id")
      .notNull()
      .references(() => academies.id, { onDelete: "cascade" }),
    /** Null for Telegram-only guardian and adult-athlete invitations. */
    email: varchar("email", { length: 255 }),
    role: academyRoleEnum("role").notNull(),
    athleteId: uuid("athlete_id"),
    tokenHash: varchar("token_hash", { length: 128 }).notNull(),
    status: invitationStatusEnum("status").notNull().default("pending"),
    invitedByUserId: uuid("invited_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    acceptedByUserId: uuid("accepted_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    tokenUnique: uniqueIndex("academy_invitations_token_unique").on(table.tokenHash),
    academyEmailIdx: index("academy_invitations_academy_email_idx").on(
      table.academyId,
      table.email,
      table.status,
    ),
    athleteTenantFk: foreignKey({
      name: "academy_invitations_athlete_tenant_fk",
      columns: [table.academyId, table.athleteId],
      foreignColumns: [athletes.academyId, athletes.id],
    }).onDelete("cascade"),
  }),
);

/** B2C profile extension for a guardian membership. */
export const guardianProfiles = pgTable(
  "guardian_profiles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    academyId: uuid("academy_id")
      .notNull()
      .references(() => academies.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    membershipId: uuid("membership_id")
      .notNull()
      .references(() => academyMemberships.id, { onDelete: "cascade" }),
    relationship: varchar("relationship", { length: 40 }).notNull().default("apoderado"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    academyUserUnique: unique("guardian_profiles_academy_user_unique").on(
      table.academyId,
      table.userId,
    ),
    academyIdUnique: unique("guardian_profiles_academy_id_unique").on(
      table.academyId,
      table.id,
    ),
    membershipUnique: uniqueIndex("guardian_profiles_membership_unique").on(table.membershipId),
    membershipTenantFk: foreignKey({
      name: "guardian_profiles_membership_tenant_fk",
      columns: [table.academyId, table.membershipId],
      foreignColumns: [academyMemberships.academyId, academyMemberships.id],
    }).onDelete("cascade"),
    userTenantFk: foreignKey({
      name: "guardian_profiles_user_tenant_fk",
      columns: [table.academyId, table.userId],
      foreignColumns: [academyMemberships.academyId, academyMemberships.userId],
    }).onDelete("cascade"),
  }),
);

export const athletes = pgTable(
  "athletes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    academyId: uuid("academy_id")
      .notNull()
      .references(() => academies.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    firstName: varchar("first_name", { length: 80 }).notNull(),
    lastName: varchar("last_name", { length: 120 }).notNull(),
    documentNumber: varchar("document_number", { length: 24 }),
    birthDate: date("birth_date"),
    jerseyNumber: integer("jersey_number"),
    isActive: boolean("is_active").notNull().default(true),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    academyIdx: index("athletes_academy_idx").on(table.academyId, table.isActive),
    userIdx: index("athletes_user_idx").on(table.academyId, table.userId),
    academyDocumentUnique: unique("athletes_academy_document_unique").on(
      table.academyId,
      table.documentNumber,
    ),
    academyUserUnique: unique("athletes_academy_user_unique").on(table.academyId, table.userId),
    academyIdUnique: unique("athletes_academy_id_unique").on(table.academyId, table.id),
    userMembershipTenantFk: foreignKey({
      name: "athletes_user_membership_tenant_fk",
      columns: [table.academyId, table.userId],
      foreignColumns: [academyMemberships.academyId, academyMemberships.userId],
    }).onDelete("restrict"),
  }),
);

export const guardianAthletes = pgTable(
  "guardian_athletes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    academyId: uuid("academy_id")
      .notNull()
      .references(() => academies.id, { onDelete: "cascade" }),
    guardianProfileId: uuid("guardian_profile_id")
      .notNull()
      .references(() => guardianProfiles.id, { onDelete: "cascade" }),
    athleteId: uuid("athlete_id")
      .notNull()
      .references(() => athletes.id, { onDelete: "cascade" }),
    isPrimary: boolean("is_primary").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    unlinkedAt: timestamp("unlinked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    academyLinkUnique: unique("guardian_athletes_academy_link_unique").on(
      table.academyId,
      table.guardianProfileId,
      table.athleteId,
    ),
    guardianIdx: index("guardian_athletes_guardian_idx").on(table.academyId, table.guardianProfileId),
    athleteIdx: index("guardian_athletes_athlete_idx").on(table.academyId, table.athleteId),
    guardianTenantFk: foreignKey({
      name: "guardian_athletes_guardian_tenant_fk",
      columns: [table.academyId, table.guardianProfileId],
      foreignColumns: [guardianProfiles.academyId, guardianProfiles.id],
    }).onDelete("cascade"),
    athleteTenantFk: foreignKey({
      name: "guardian_athletes_athlete_tenant_fk",
      columns: [table.academyId, table.athleteId],
      foreignColumns: [athletes.academyId, athletes.id],
    }).onDelete("cascade"),
  }),
);

export const trainingGroups = pgTable(
  "training_groups",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    academyId: uuid("academy_id")
      .notNull()
      .references(() => academies.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 100 }).notNull(),
    category: varchar("category", { length: 40 }).notNull(),
    coachUserId: uuid("coach_user_id").references(() => users.id, { onDelete: "set null" }),
    monthlyFee: decimal("monthly_fee", { precision: 10, scale: 2 }).notNull().default("180"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    academyNameUnique: unique("training_groups_academy_name_unique").on(
      table.academyId,
      table.name,
    ),
    academyIdx: index("training_groups_academy_idx").on(table.academyId, table.isActive),
    academyIdUnique: unique("training_groups_academy_id_unique").on(table.academyId, table.id),
  }),
);

export const enrollments = pgTable(
  "enrollments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    academyId: uuid("academy_id")
      .notNull()
      .references(() => academies.id, { onDelete: "cascade" }),
    athleteId: uuid("athlete_id")
      .notNull()
      .references(() => athletes.id, { onDelete: "cascade" }),
    groupId: uuid("group_id")
      .notNull()
      .references(() => trainingGroups.id, { onDelete: "cascade" }),
    monthlyFee: decimal("monthly_fee", { precision: 10, scale: 2 }).notNull(),
    enrolledAt: date("enrolled_at").default(sql`CURRENT_DATE`).notNull(),
    status: enrollmentStatusEnum("status").notNull().default("active"),
    pausedAt: timestamp("paused_at", { withTimezone: true }),
    endedAt: date("ended_at"),
  },
  (table) => ({
    athleteOpenGroupUnique: uniqueIndex("enrollments_one_open_per_athlete_group_unique")
      .on(table.academyId, table.athleteId, table.groupId)
      .where(sql`${table.status} in ('active', 'paused')`),
    academyIdx: index("enrollments_academy_idx").on(table.academyId, table.status),
    athleteTenantFk: foreignKey({
      name: "enrollments_athlete_tenant_fk",
      columns: [table.academyId, table.athleteId],
      foreignColumns: [athletes.academyId, athletes.id],
    }).onDelete("cascade"),
    groupTenantFk: foreignKey({
      name: "enrollments_group_tenant_fk",
      columns: [table.academyId, table.groupId],
      foreignColumns: [trainingGroups.academyId, trainingGroups.id],
    }).onDelete("cascade"),
  }),
);

/** One monthly obligation per athlete and academy; this powers debt reports. */
export const billingCharges = pgTable(
  "billing_charges",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    academyId: uuid("academy_id")
      .notNull()
      .references(() => academies.id, { onDelete: "cascade" }),
    athleteId: uuid("athlete_id")
      .notNull()
      .references(() => athletes.id, { onDelete: "cascade" }),
    enrollmentId: uuid("enrollment_id").references(() => enrollments.id, {
      onDelete: "set null",
    }),
    billingPeriod: varchar("billing_period", { length: 7 }).notNull(),
    dueDate: date("due_date").notNull(),
    amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
    paidAmount: decimal("paid_amount", { precision: 10, scale: 2 }).notNull().default("0"),
    currency: varchar("currency", { length: 3 }).notNull().default("PEN"),
    status: billingChargeStatusEnum("status").notNull().default("pending"),
    notes: text("notes"),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    athletePeriodUnique: unique("billing_charges_academy_athlete_period_unique").on(
      table.academyId,
      table.athleteId,
      table.billingPeriod,
    ),
    academyStatusDueIdx: index("billing_charges_academy_status_due_idx").on(
      table.academyId,
      table.status,
      table.dueDate,
    ),
    athleteIdx: index("billing_charges_athlete_idx").on(table.academyId, table.athleteId),
    academyIdUnique: unique("billing_charges_academy_id_unique").on(table.academyId, table.id),
    athleteTenantFk: foreignKey({
      name: "billing_charges_athlete_tenant_fk",
      columns: [table.academyId, table.athleteId],
      foreignColumns: [athletes.academyId, athletes.id],
    }).onDelete("cascade"),
  }),
);

/** Recurring weekly timetable from which concrete training sessions are generated. */
export const trainingGroupSchedules = pgTable(
  "training_group_schedules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    academyId: uuid("academy_id")
      .notNull()
      .references(() => academies.id, { onDelete: "cascade" }),
    groupId: uuid("group_id")
      .notNull()
      .references(() => trainingGroups.id, { onDelete: "cascade" }),
    /** ISO weekday: 1 = Monday ... 7 = Sunday. */
    dayOfWeek: integer("day_of_week").notNull(),
    startTime: time("start_time").notNull(),
    endTime: time("end_time").notNull(),
    location: varchar("location", { length: 160 }).notNull(),
    effectiveFrom: date("effective_from").default(sql`CURRENT_DATE`).notNull(),
    effectiveUntil: date("effective_until"),
    isActive: boolean("is_active").notNull().default(true),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    academyDayIdx: index("training_group_schedules_academy_day_idx").on(
      table.academyId,
      table.dayOfWeek,
      table.isActive,
    ),
    groupDayIdx: index("training_group_schedules_group_day_idx").on(
      table.groupId,
      table.dayOfWeek,
      table.isActive,
    ),
    groupTimeUnique: unique("training_group_schedules_group_time_unique").on(
      table.academyId,
      table.groupId,
      table.dayOfWeek,
      table.startTime,
      table.effectiveFrom,
    ),
    academyIdUnique: unique("training_group_schedules_academy_id_unique").on(
      table.academyId,
      table.id,
    ),
    weekdayRangeCheck: check(
      "training_group_schedules_weekday_range_check",
      sql`${table.dayOfWeek} between 1 and 7`,
    ),
    timeRangeCheck: check(
      "training_group_schedules_time_range_check",
      sql`${table.startTime} < ${table.endTime}`,
    ),
    groupTenantFk: foreignKey({
      name: "training_group_schedules_group_tenant_fk",
      columns: [table.academyId, table.groupId],
      foreignColumns: [trainingGroups.academyId, trainingGroups.id],
    }).onDelete("cascade"),
  }),
);

/** One-off holiday or reschedule override for a weekly rule. */
export const scheduleExceptions = pgTable(
  "schedule_exceptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    academyId: uuid("academy_id")
      .notNull()
      .references(() => academies.id, { onDelete: "cascade" }),
    scheduleId: uuid("schedule_id")
      .notNull()
      .references(() => trainingGroupSchedules.id, { onDelete: "cascade" }),
    exceptionDate: date("exception_date").notNull(),
    type: scheduleExceptionTypeEnum("type").notNull(),
    replacementDate: date("replacement_date"),
    startTime: time("start_time"),
    endTime: time("end_time"),
    location: varchar("location", { length: 160 }),
    reason: text("reason"),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    scheduleDateUnique: unique("schedule_exceptions_academy_schedule_date_unique").on(
      table.academyId,
      table.scheduleId,
      table.exceptionDate,
    ),
    academyDateIdx: index("schedule_exceptions_academy_date_idx").on(
      table.academyId,
      table.exceptionDate,
    ),
    scheduleTenantFk: foreignKey({
      name: "schedule_exceptions_schedule_tenant_fk",
      columns: [table.academyId, table.scheduleId],
      foreignColumns: [trainingGroupSchedules.academyId, trainingGroupSchedules.id],
    }).onDelete("cascade"),
  }),
);

export const trainingSessions = pgTable(
  "training_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    academyId: uuid("academy_id")
      .notNull()
      .references(() => academies.id, { onDelete: "cascade" }),
    groupId: uuid("group_id")
      .notNull()
      .references(() => trainingGroups.id, { onDelete: "cascade" }),
    scheduleId: uuid("schedule_id").references(() => trainingGroupSchedules.id, {
      onDelete: "set null",
    }),
    sessionDate: date("session_date").notNull(),
    startTime: time("start_time").notNull(),
    endTime: time("end_time").notNull(),
    location: varchar("location", { length: 160 }).notNull(),
    status: sessionStatusEnum("status").notNull().default("scheduled"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    academyDateIdx: index("training_sessions_academy_date_idx").on(
      table.academyId,
      table.sessionDate,
    ),
    groupDateIdx: index("training_sessions_group_date_idx").on(table.groupId, table.sessionDate),
    scheduleDateIdx: index("training_sessions_schedule_date_idx").on(
      table.academyId,
      table.scheduleId,
      table.sessionDate,
    ),
    scheduleDateUnique: unique("training_sessions_academy_schedule_date_unique").on(
      table.academyId,
      table.scheduleId,
      table.sessionDate,
    ),
    academyIdUnique: unique("training_sessions_academy_id_unique").on(table.academyId, table.id),
    groupTenantFk: foreignKey({
      name: "training_sessions_group_tenant_fk",
      columns: [table.academyId, table.groupId],
      foreignColumns: [trainingGroups.academyId, trainingGroups.id],
    }).onDelete("cascade"),
  }),
);

export const attendance = pgTable(
  "attendance",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    academyId: uuid("academy_id")
      .notNull()
      .references(() => academies.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => trainingSessions.id, { onDelete: "cascade" }),
    athleteId: uuid("athlete_id")
      .notNull()
      .references(() => athletes.id, { onDelete: "cascade" }),
    status: attendanceStatusEnum("status").notNull(),
    markedByUserId: uuid("marked_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    markedAt: timestamp("marked_at", { withTimezone: true }).defaultNow().notNull(),
    note: text("note"),
  },
  (table) => ({
    sessionAthleteUnique: unique("attendance_academy_session_athlete_unique").on(
      table.academyId,
      table.sessionId,
      table.athleteId,
    ),
    academySessionIdx: index("attendance_academy_session_idx").on(
      table.academyId,
      table.sessionId,
    ),
    sessionTenantFk: foreignKey({
      name: "attendance_session_tenant_fk",
      columns: [table.academyId, table.sessionId],
      foreignColumns: [trainingSessions.academyId, trainingSessions.id],
    }).onDelete("cascade"),
    athleteTenantFk: foreignKey({
      name: "attendance_athlete_tenant_fk",
      columns: [table.academyId, table.athleteId],
      foreignColumns: [athletes.academyId, athletes.id],
    }).onDelete("cascade"),
  }),
);

export const paymentReceipts = pgTable(
  "payment_receipts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    academyId: uuid("academy_id")
      .notNull()
      .references(() => academies.id, { onDelete: "cascade" }),
    athleteId: uuid("athlete_id")
      .notNull()
      .references(() => athletes.id, { onDelete: "cascade" }),
    guardianProfileId: uuid("guardian_profile_id").references(() => guardianProfiles.id, {
      onDelete: "set null",
    }),
    billingPeriod: varchar("billing_period", { length: 7 }).notNull(),
    declaredAmount: decimal("declared_amount", { precision: 10, scale: 2 }).notNull(),
    extractedAmount: decimal("extracted_amount", { precision: 10, scale: 2 }),
    currency: varchar("currency", { length: 3 }).notNull().default("PEN"),
    method: paymentMethodEnum("method").notNull(),
    operationNumber: varchar("operation_number", { length: 80 }),
    operationDate: timestamp("operation_date", { withTimezone: true }),
    imageKey: text("image_key"),
    imageAssetId: uuid("image_asset_id").references(() => fileAssets.id, {
      onDelete: "set null",
    }),
    status: paymentStatusEnum("status").notNull().default("pending_review"),
    verificationSource: verificationSourceEnum("verification_source"),
    aiConfidence: decimal("ai_confidence", { precision: 5, scale: 4 }),
    aiExtracted: jsonb("ai_extracted"),
    rejectionReason: text("rejection_reason"),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    academyIdUnique: unique("payment_receipts_academy_id_unique").on(
      table.academyId,
      table.id,
    ),
    athleteTenantFk: foreignKey({
      name: "payment_receipts_athlete_tenant_fk",
      columns: [table.academyId, table.athleteId],
      foreignColumns: [athletes.academyId, athletes.id],
    }).onDelete("cascade"),
    academyStatusIdx: index("payment_receipts_academy_status_idx").on(
      table.academyId,
      table.status,
      table.submittedAt,
    ),
    operationUnique: unique("payment_receipts_academy_operation_unique").on(
      table.academyId,
      table.operationNumber,
    ),
  }),
);

/** Allocates a verified receipt to one or more monthly charges. */
export const paymentAllocations = pgTable(
  "payment_allocations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    academyId: uuid("academy_id")
      .notNull()
      .references(() => academies.id, { onDelete: "cascade" }),
    paymentReceiptId: uuid("payment_receipt_id")
      .notNull()
      .references(() => paymentReceipts.id, { onDelete: "cascade" }),
    billingChargeId: uuid("billing_charge_id")
      .notNull()
      .references(() => billingCharges.id, { onDelete: "cascade" }),
    amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
    allocatedByUserId: uuid("allocated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    allocatedAt: timestamp("allocated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    receiptTenantFk: foreignKey({
      name: "payment_allocations_receipt_tenant_fk",
      columns: [table.academyId, table.paymentReceiptId],
      foreignColumns: [paymentReceipts.academyId, paymentReceipts.id],
    }).onDelete("cascade"),
    chargeTenantFk: foreignKey({
      name: "payment_allocations_charge_tenant_fk",
      columns: [table.academyId, table.billingChargeId],
      foreignColumns: [billingCharges.academyId, billingCharges.id],
    }).onDelete("cascade"),
    receiptChargeUnique: unique("payment_allocations_receipt_charge_unique").on(
      table.paymentReceiptId,
      table.billingChargeId,
    ),
    chargeIdx: index("payment_allocations_charge_idx").on(table.academyId, table.billingChargeId),
    receiptIdx: index("payment_allocations_receipt_idx").on(
      table.academyId,
      table.paymentReceiptId,
    ),
  }),
);

/** Per-academy Telegram identity mapping, so one Telegram user can serve many tenants. */
export const telegramBindings = pgTable(
  "telegram_bindings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    academyId: uuid("academy_id")
      .notNull()
      .references(() => academies.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    telegramUserId: varchar("telegram_user_id", { length: 64 }).notNull(),
    chatId: varchar("chat_id", { length: 64 }).notNull(),
    isActive: boolean("is_active").notNull().default(true),
    linkedAt: timestamp("linked_at", { withTimezone: true }).defaultNow().notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  },
  (table) => ({
    membershipTenantFk: foreignKey({
      name: "telegram_bindings_membership_tenant_fk",
      columns: [table.academyId, table.userId],
      foreignColumns: [academyMemberships.academyId, academyMemberships.userId],
    }).onDelete("cascade"),
    academyTelegramUnique: unique("telegram_bindings_academy_telegram_unique").on(
      table.academyId,
      table.telegramUserId,
    ),
    academyUserUnique: unique("telegram_bindings_academy_user_unique").on(
      table.academyId,
      table.userId,
    ),
  }),
);

/** Durable conversational state for webhook/serverless Telegram flows. */
export const telegramFlowSessions = pgTable(
  "telegram_flow_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    academyId: uuid("academy_id").references(() => academies.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    guardianProfileId: uuid("guardian_profile_id").references(() => guardianProfiles.id, {
      onDelete: "set null",
    }),
    athleteId: uuid("athlete_id").references(() => athletes.id, { onDelete: "set null" }),
    telegramUserId: varchar("telegram_user_id", { length: 64 }).notNull(),
    chatId: varchar("chat_id", { length: 64 }).notNull(),
    flow: telegramFlowTypeEnum("flow").notNull().default("payment_submission"),
    step: telegramFlowStepEnum("step").notNull().default("select_academy"),
    status: telegramFlowStatusEnum("status").notNull().default("active"),
    billingPeriod: varchar("billing_period", { length: 7 }),
    declaredAmount: decimal("declared_amount", { precision: 10, scale: 2 }),
    paymentMethod: paymentMethodEnum("payment_method"),
    telegramFileId: varchar("telegram_file_id", { length: 256 }),
    telegramFileMimeType: varchar("telegram_file_mime_type", { length: 100 }),
    metadata: jsonb("metadata"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    activeChatIdx: index("telegram_flow_sessions_active_chat_idx").on(
      table.telegramUserId,
      table.chatId,
      table.status,
      table.expiresAt,
    ),
    academyIdx: index("telegram_flow_sessions_academy_idx").on(table.academyId, table.status),
  }),
);

/** academy_id is nullable only for platform-wide events performed by you. */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    scope: auditScopeEnum("scope").notNull(),
    academyId: uuid("academy_id").references(() => academies.id, { onDelete: "cascade" }),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    action: varchar("action", { length: 100 }).notNull(),
    entityType: varchar("entity_type", { length: 80 }).notNull(),
    entityId: uuid("entity_id"),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    academyCreatedIdx: index("audit_logs_academy_created_idx").on(
      table.academyId,
      table.createdAt,
    ),
    actorCreatedIdx: index("audit_logs_actor_created_idx").on(table.actorUserId, table.createdAt),
  }),
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    academyId: uuid("academy_id").references(() => academies.id, { onDelete: "cascade" }),
    type: notificationTypeEnum("type").notNull(),
    title: varchar("title", { length: 160 }).notNull(),
    body: text("body").notNull(),
    entityType: varchar("entity_type", { length: 80 }),
    entityId: uuid("entity_id"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    userReadIdx: index("notifications_user_read_idx").on(table.userId, table.readAt, table.createdAt),
    academyCreatedIdx: index("notifications_academy_created_idx").on(
      table.academyId,
      table.createdAt,
    ),
  }),
);

export const usersRelations = relations(users, ({ one, many }) => ({
  platformMember: one(platformMembers),
  authIdentities: many(authIdentities),
  authSessions: many(authSessions),
  authVerificationTokens: many(authVerificationTokens),
  createdAcademies: many(academies),
  memberships: many(academyMemberships, { relationName: "membershipUser" }),
  invitedMemberships: many(academyMemberships, { relationName: "membershipInviter" }),
  guardianProfiles: many(guardianProfiles),
  linkedAthletes: many(athletes, { relationName: "athleteUser" }),
  createdAthletes: many(athletes, { relationName: "athleteCreator" }),
  createdSchedules: many(trainingGroupSchedules, { relationName: "scheduleCreator" }),
  coachedGroups: many(trainingGroups),
  attendanceMarks: many(attendance),
  paymentReviews: many(paymentReceipts),
  createdCharges: many(billingCharges, { relationName: "chargeCreator" }),
  allocatedPayments: many(paymentAllocations, { relationName: "allocationAuthor" }),
  uploadedAssets: many(fileAssets, { relationName: "assetUploader" }),
  telegramBindings: many(telegramBindings),
  telegramFlows: many(telegramFlowSessions),
  notifications: many(notifications),
  auditLogs: many(auditLogs),
}));

export const authIdentitiesRelations = relations(authIdentities, ({ one }) => ({
  user: one(users, {
    fields: [authIdentities.userId],
    references: [users.id],
  }),
}));

export const authSessionsRelations = relations(authSessions, ({ one }) => ({
  user: one(users, {
    fields: [authSessions.userId],
    references: [users.id],
  }),
}));

export const authVerificationTokensRelations = relations(authVerificationTokens, ({ one }) => ({
  user: one(users, {
    fields: [authVerificationTokens.userId],
    references: [users.id],
  }),
}));

export const platformMembersRelations = relations(platformMembers, ({ one }) => ({
  user: one(users, {
    fields: [platformMembers.userId],
    references: [users.id],
  }),
}));

export const academiesRelations = relations(academies, ({ one, many }) => ({
  createdBy: one(users, {
    fields: [academies.createdByUserId],
    references: [users.id],
  }),
  subscription: one(academySubscriptions),
  settings: one(academySettings),
  memberships: many(academyMemberships),
  invitations: many(academyInvitations),
  guardianProfiles: many(guardianProfiles),
  athletes: many(athletes),
  groups: many(trainingGroups),
  schedules: many(trainingGroupSchedules),
  scheduleExceptions: many(scheduleExceptions),
  receipts: many(paymentReceipts),
  billingCharges: many(billingCharges),
  paymentAllocations: many(paymentAllocations),
  fileAssets: many(fileAssets),
  telegramBindings: many(telegramBindings),
  telegramFlows: many(telegramFlowSessions),
  notifications: many(notifications),
  auditLogs: many(auditLogs),
}));

export const academySubscriptionsRelations = relations(academySubscriptions, ({ one }) => ({
  academy: one(academies, {
    fields: [academySubscriptions.academyId],
    references: [academies.id],
  }),
}));

export const academySettingsRelations = relations(academySettings, ({ one }) => ({
  academy: one(academies, {
    fields: [academySettings.academyId],
    references: [academies.id],
  }),
}));

export const academyMembershipsRelations = relations(academyMemberships, ({ one }) => ({
  academy: one(academies, {
    fields: [academyMemberships.academyId],
    references: [academies.id],
  }),
  user: one(users, {
    fields: [academyMemberships.userId],
    references: [users.id],
    relationName: "membershipUser",
  }),
  invitedBy: one(users, {
    fields: [academyMemberships.invitedByUserId],
    references: [users.id],
    relationName: "membershipInviter",
  }),
  guardianProfile: one(guardianProfiles),
}));

export const academyInvitationsRelations = relations(academyInvitations, ({ one }) => ({
  academy: one(academies, {
    fields: [academyInvitations.academyId],
    references: [academies.id],
  }),
  athlete: one(athletes, {
    fields: [academyInvitations.athleteId],
    references: [athletes.id],
  }),
  invitedBy: one(users, {
    fields: [academyInvitations.invitedByUserId],
    references: [users.id],
  }),
  acceptedBy: one(users, {
    fields: [academyInvitations.acceptedByUserId],
    references: [users.id],
  }),
}));

export const guardianProfilesRelations = relations(guardianProfiles, ({ one, many }) => ({
  academy: one(academies, {
    fields: [guardianProfiles.academyId],
    references: [academies.id],
  }),
  user: one(users, {
    fields: [guardianProfiles.userId],
    references: [users.id],
  }),
  membership: one(academyMemberships, {
    fields: [guardianProfiles.membershipId],
    references: [academyMemberships.id],
  }),
  athletes: many(guardianAthletes),
  receipts: many(paymentReceipts),
  telegramFlows: many(telegramFlowSessions),
}));

export const athletesRelations = relations(athletes, ({ one, many }) => ({
  academy: one(academies, {
    fields: [athletes.academyId],
    references: [academies.id],
  }),
  invitations: many(academyInvitations),
  user: one(users, {
    fields: [athletes.userId],
    references: [users.id],
    relationName: "athleteUser",
  }),
  createdBy: one(users, {
    fields: [athletes.createdByUserId],
    references: [users.id],
    relationName: "athleteCreator",
  }),
  guardians: many(guardianAthletes),
  enrollments: many(enrollments),
  attendance: many(attendance),
  receipts: many(paymentReceipts),
  billingCharges: many(billingCharges),
  telegramFlows: many(telegramFlowSessions),
}));

export const guardianAthletesRelations = relations(guardianAthletes, ({ one }) => ({
  academy: one(academies, {
    fields: [guardianAthletes.academyId],
    references: [academies.id],
  }),
  guardian: one(guardianProfiles, {
    fields: [guardianAthletes.guardianProfileId],
    references: [guardianProfiles.id],
  }),
  athlete: one(athletes, {
    fields: [guardianAthletes.athleteId],
    references: [athletes.id],
  }),
}));

export const trainingGroupsRelations = relations(trainingGroups, ({ one, many }) => ({
  academy: one(academies, {
    fields: [trainingGroups.academyId],
    references: [academies.id],
  }),
  coach: one(users, {
    fields: [trainingGroups.coachUserId],
    references: [users.id],
  }),
  enrollments: many(enrollments),
  schedules: many(trainingGroupSchedules),
  sessions: many(trainingSessions),
}));

export const enrollmentsRelations = relations(enrollments, ({ one, many }) => ({
  academy: one(academies, {
    fields: [enrollments.academyId],
    references: [academies.id],
  }),
  athlete: one(athletes, {
    fields: [enrollments.athleteId],
    references: [athletes.id],
  }),
  group: one(trainingGroups, {
    fields: [enrollments.groupId],
    references: [trainingGroups.id],
  }),
  billingCharges: many(billingCharges),
}));

export const trainingGroupSchedulesRelations = relations(
  trainingGroupSchedules,
  ({ one, many }) => ({
    academy: one(academies, {
      fields: [trainingGroupSchedules.academyId],
      references: [academies.id],
    }),
    group: one(trainingGroups, {
      fields: [trainingGroupSchedules.groupId],
      references: [trainingGroups.id],
    }),
    createdBy: one(users, {
      fields: [trainingGroupSchedules.createdByUserId],
      references: [users.id],
      relationName: "scheduleCreator",
    }),
    sessions: many(trainingSessions),
    exceptions: many(scheduleExceptions),
  }),
);

export const scheduleExceptionsRelations = relations(scheduleExceptions, ({ one }) => ({
  academy: one(academies, {
    fields: [scheduleExceptions.academyId],
    references: [academies.id],
  }),
  schedule: one(trainingGroupSchedules, {
    fields: [scheduleExceptions.scheduleId],
    references: [trainingGroupSchedules.id],
  }),
  createdBy: one(users, {
    fields: [scheduleExceptions.createdByUserId],
    references: [users.id],
  }),
}));

export const trainingSessionsRelations = relations(trainingSessions, ({ one, many }) => ({
  academy: one(academies, {
    fields: [trainingSessions.academyId],
    references: [academies.id],
  }),
  group: one(trainingGroups, {
    fields: [trainingSessions.groupId],
    references: [trainingGroups.id],
  }),
  schedule: one(trainingGroupSchedules, {
    fields: [trainingSessions.scheduleId],
    references: [trainingGroupSchedules.id],
  }),
  attendance: many(attendance),
}));

export const attendanceRelations = relations(attendance, ({ one }) => ({
  academy: one(academies, {
    fields: [attendance.academyId],
    references: [academies.id],
  }),
  session: one(trainingSessions, {
    fields: [attendance.sessionId],
    references: [trainingSessions.id],
  }),
  athlete: one(athletes, {
    fields: [attendance.athleteId],
    references: [athletes.id],
  }),
  markedBy: one(users, {
    fields: [attendance.markedByUserId],
    references: [users.id],
  }),
}));

export const paymentReceiptsRelations = relations(paymentReceipts, ({ one, many }) => ({
  academy: one(academies, {
    fields: [paymentReceipts.academyId],
    references: [academies.id],
  }),
  athlete: one(athletes, {
    fields: [paymentReceipts.athleteId],
    references: [athletes.id],
  }),
  guardian: one(guardianProfiles, {
    fields: [paymentReceipts.guardianProfileId],
    references: [guardianProfiles.id],
  }),
  reviewedBy: one(users, {
    fields: [paymentReceipts.reviewedByUserId],
    references: [users.id],
  }),
  imageAsset: one(fileAssets, {
    fields: [paymentReceipts.imageAssetId],
    references: [fileAssets.id],
  }),
  allocations: many(paymentAllocations),
}));

export const fileAssetsRelations = relations(fileAssets, ({ one, many }) => ({
  academy: one(academies, {
    fields: [fileAssets.academyId],
    references: [academies.id],
  }),
  uploadedBy: one(users, {
    fields: [fileAssets.uploadedByUserId],
    references: [users.id],
    relationName: "assetUploader",
  }),
  paymentReceipts: many(paymentReceipts),
}));

export const billingChargesRelations = relations(billingCharges, ({ one, many }) => ({
  academy: one(academies, {
    fields: [billingCharges.academyId],
    references: [academies.id],
  }),
  athlete: one(athletes, {
    fields: [billingCharges.athleteId],
    references: [athletes.id],
  }),
  enrollment: one(enrollments, {
    fields: [billingCharges.enrollmentId],
    references: [enrollments.id],
  }),
  createdBy: one(users, {
    fields: [billingCharges.createdByUserId],
    references: [users.id],
    relationName: "chargeCreator",
  }),
  allocations: many(paymentAllocations),
}));

export const paymentAllocationsRelations = relations(paymentAllocations, ({ one }) => ({
  academy: one(academies, {
    fields: [paymentAllocations.academyId],
    references: [academies.id],
  }),
  receipt: one(paymentReceipts, {
    fields: [paymentAllocations.paymentReceiptId],
    references: [paymentReceipts.id],
  }),
  charge: one(billingCharges, {
    fields: [paymentAllocations.billingChargeId],
    references: [billingCharges.id],
  }),
  allocatedBy: one(users, {
    fields: [paymentAllocations.allocatedByUserId],
    references: [users.id],
    relationName: "allocationAuthor",
  }),
}));

export const telegramBindingsRelations = relations(telegramBindings, ({ one }) => ({
  academy: one(academies, {
    fields: [telegramBindings.academyId],
    references: [academies.id],
  }),
  user: one(users, {
    fields: [telegramBindings.userId],
    references: [users.id],
  }),
}));

export const telegramFlowSessionsRelations = relations(telegramFlowSessions, ({ one }) => ({
  academy: one(academies, {
    fields: [telegramFlowSessions.academyId],
    references: [academies.id],
  }),
  user: one(users, {
    fields: [telegramFlowSessions.userId],
    references: [users.id],
  }),
  guardian: one(guardianProfiles, {
    fields: [telegramFlowSessions.guardianProfileId],
    references: [guardianProfiles.id],
  }),
  athlete: one(athletes, {
    fields: [telegramFlowSessions.athleteId],
    references: [athletes.id],
  }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  academy: one(academies, {
    fields: [auditLogs.academyId],
    references: [academies.id],
  }),
  actor: one(users, {
    fields: [auditLogs.actorUserId],
    references: [users.id],
  }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(users, {
    fields: [notifications.userId],
    references: [users.id],
  }),
  academy: one(academies, {
    fields: [notifications.academyId],
    references: [academies.id],
  }),
}));

export type User = typeof users.$inferSelect;
export type AuthIdentity = typeof authIdentities.$inferSelect;
export type AuthSession = typeof authSessions.$inferSelect;
export type PlatformMember = typeof platformMembers.$inferSelect;
export type Academy = typeof academies.$inferSelect;
export type AcademyMembership = typeof academyMemberships.$inferSelect;
export type GuardianProfile = typeof guardianProfiles.$inferSelect;
export type Athlete = typeof athletes.$inferSelect;
export type TrainingGroupSchedule = typeof trainingGroupSchedules.$inferSelect;
export type ScheduleException = typeof scheduleExceptions.$inferSelect;
export type TrainingSession = typeof trainingSessions.$inferSelect;
export type BillingCharge = typeof billingCharges.$inferSelect;
export type PaymentReceipt = typeof paymentReceipts.$inferSelect;
export type PaymentAllocation = typeof paymentAllocations.$inferSelect;
export type FileAsset = typeof fileAssets.$inferSelect;
export type TelegramFlowSession = typeof telegramFlowSessions.$inferSelect;
