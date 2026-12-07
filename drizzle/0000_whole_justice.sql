CREATE TYPE "public"."academy_role" AS ENUM('academy_owner', 'academy_admin', 'finance', 'coach', 'guardian', 'viewer');--> statement-breakpoint
CREATE TYPE "public"."academy_status" AS ENUM('trialing', 'active', 'suspended', 'archived');--> statement-breakpoint
CREATE TYPE "public"."attendance_status" AS ENUM('present', 'absent', 'late', 'excused', 'pending');--> statement-breakpoint
CREATE TYPE "public"."audit_scope" AS ENUM('platform', 'academy');--> statement-breakpoint
CREATE TYPE "public"."invitation_status" AS ENUM('pending', 'accepted', 'expired', 'revoked');--> statement-breakpoint
CREATE TYPE "public"."membership_status" AS ENUM('invited', 'active', 'suspended', 'revoked');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('yape', 'plin');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('pending_review', 'verified', 'rejected', 'needs_review');--> statement-breakpoint
CREATE TYPE "public"."platform_role" AS ENUM('platform_owner', 'platform_admin', 'platform_support');--> statement-breakpoint
CREATE TYPE "public"."session_status" AS ENUM('scheduled', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."subscription_plan" AS ENUM('starter', 'growth', 'pro', 'enterprise');--> statement-breakpoint
CREATE TYPE "public"."subscription_status" AS ENUM('trialing', 'active', 'past_due', 'paused', 'canceled');--> statement-breakpoint
CREATE TYPE "public"."user_status" AS ENUM('active', 'inactive', 'blocked');--> statement-breakpoint
CREATE TYPE "public"."verification_source" AS ENUM('gemini', 'manual');--> statement-breakpoint
CREATE TABLE "academies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"legal_name" varchar(180) NOT NULL,
	"display_name" varchar(120) NOT NULL,
	"slug" varchar(80) NOT NULL,
	"status" "academy_status" DEFAULT 'trialing' NOT NULL,
	"timezone" varchar(64) DEFAULT 'America/Lima' NOT NULL,
	"currency" varchar(3) DEFAULT 'PEN' NOT NULL,
	"contact_email" varchar(255),
	"contact_phone" varchar(32),
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "academy_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"academy_id" uuid NOT NULL,
	"email" varchar(255) NOT NULL,
	"role" "academy_role" NOT NULL,
	"token_hash" varchar(128) NOT NULL,
	"status" "invitation_status" DEFAULT 'pending' NOT NULL,
	"invited_by_user_id" uuid,
	"accepted_by_user_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "academy_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"academy_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "academy_role" NOT NULL,
	"status" "membership_status" DEFAULT 'active' NOT NULL,
	"invited_by_user_id" uuid,
	"invited_at" timestamp with time zone,
	"accepted_at" timestamp with time zone,
	"last_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academy_memberships_academy_user_unique" UNIQUE("academy_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "academy_settings" (
	"academy_id" uuid PRIMARY KEY NOT NULL,
	"default_monthly_fee" numeric(10, 2) DEFAULT '180' NOT NULL,
	"billing_day" integer DEFAULT 5 NOT NULL,
	"yape_display_name" varchar(120),
	"yape_phone" varchar(32),
	"plin_display_name" varchar(120),
	"plin_phone" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "academy_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"academy_id" uuid NOT NULL,
	"plan" "subscription_plan" DEFAULT 'starter' NOT NULL,
	"status" "subscription_status" DEFAULT 'trialing' NOT NULL,
	"monthly_price" numeric(10, 2) DEFAULT '0' NOT NULL,
	"max_athletes" integer DEFAULT 100 NOT NULL,
	"provider_customer_id" varchar(120),
	"provider_subscription_id" varchar(120),
	"trial_ends_at" timestamp with time zone,
	"current_period_ends_at" timestamp with time zone,
	"canceled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "athletes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"academy_id" uuid NOT NULL,
	"user_id" uuid,
	"first_name" varchar(80) NOT NULL,
	"last_name" varchar(120) NOT NULL,
	"document_number" varchar(24),
	"birth_date" date,
	"jersey_number" integer,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "athletes_academy_document_unique" UNIQUE("academy_id","document_number")
);
--> statement-breakpoint
CREATE TABLE "attendance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"academy_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"athlete_id" uuid NOT NULL,
	"status" "attendance_status" NOT NULL,
	"marked_by_user_id" uuid,
	"marked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"note" text,
	CONSTRAINT "attendance_academy_session_athlete_unique" UNIQUE("academy_id","session_id","athlete_id")
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scope" "audit_scope" NOT NULL,
	"academy_id" uuid,
	"actor_user_id" uuid,
	"action" varchar(100) NOT NULL,
	"entity_type" varchar(80) NOT NULL,
	"entity_id" uuid,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "enrollments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"academy_id" uuid NOT NULL,
	"athlete_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"monthly_fee" numeric(10, 2) NOT NULL,
	"enrolled_at" date DEFAULT CURRENT_DATE NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "enrollments_academy_athlete_group_unique" UNIQUE("academy_id","athlete_id","group_id")
);
--> statement-breakpoint
CREATE TABLE "guardian_athletes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"academy_id" uuid NOT NULL,
	"guardian_profile_id" uuid NOT NULL,
	"athlete_id" uuid NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guardian_athletes_academy_link_unique" UNIQUE("academy_id","guardian_profile_id","athlete_id")
);
--> statement-breakpoint
CREATE TABLE "guardian_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"academy_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"relationship" varchar(40) DEFAULT 'apoderado' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guardian_profiles_academy_user_unique" UNIQUE("academy_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "payment_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"academy_id" uuid NOT NULL,
	"athlete_id" uuid NOT NULL,
	"guardian_profile_id" uuid,
	"billing_period" varchar(7) NOT NULL,
	"declared_amount" numeric(10, 2) NOT NULL,
	"extracted_amount" numeric(10, 2),
	"currency" varchar(3) DEFAULT 'PEN' NOT NULL,
	"method" "payment_method" NOT NULL,
	"operation_number" varchar(80),
	"operation_date" timestamp with time zone,
	"image_key" text,
	"status" "payment_status" DEFAULT 'pending_review' NOT NULL,
	"verification_source" "verification_source",
	"ai_confidence" numeric(5, 4),
	"ai_extracted" jsonb,
	"rejection_reason" text,
	"reviewed_by_user_id" uuid,
	"reviewed_at" timestamp with time zone,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_receipts_academy_operation_unique" UNIQUE("academy_id","operation_number")
);
--> statement-breakpoint
CREATE TABLE "platform_members" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"role" "platform_role" DEFAULT 'platform_support' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "telegram_bindings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"academy_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"telegram_user_id" varchar(64) NOT NULL,
	"chat_id" varchar(64) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"linked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone,
	CONSTRAINT "telegram_bindings_academy_telegram_unique" UNIQUE("academy_id","telegram_user_id"),
	CONSTRAINT "telegram_bindings_academy_user_unique" UNIQUE("academy_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "training_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"academy_id" uuid NOT NULL,
	"name" varchar(100) NOT NULL,
	"category" varchar(40) NOT NULL,
	"coach_user_id" uuid,
	"monthly_fee" numeric(10, 2) DEFAULT '180' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "training_groups_academy_name_unique" UNIQUE("academy_id","name")
);
--> statement-breakpoint
CREATE TABLE "training_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"academy_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"session_date" date NOT NULL,
	"start_time" time NOT NULL,
	"end_time" time NOT NULL,
	"location" varchar(160) NOT NULL,
	"status" "session_status" DEFAULT 'scheduled' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" varchar(160) NOT NULL,
	"email" varchar(255),
	"phone" varchar(32),
	"telegram_user_id" varchar(64),
	"status" "user_status" DEFAULT 'active' NOT NULL,
	"locale" varchar(12) DEFAULT 'es-PE' NOT NULL,
	"timezone" varchar(64) DEFAULT 'America/Lima' NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "academies" ADD CONSTRAINT "academies_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academy_invitations" ADD CONSTRAINT "academy_invitations_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academy_invitations" ADD CONSTRAINT "academy_invitations_invited_by_user_id_users_id_fk" FOREIGN KEY ("invited_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academy_invitations" ADD CONSTRAINT "academy_invitations_accepted_by_user_id_users_id_fk" FOREIGN KEY ("accepted_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academy_memberships" ADD CONSTRAINT "academy_memberships_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academy_memberships" ADD CONSTRAINT "academy_memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academy_memberships" ADD CONSTRAINT "academy_memberships_invited_by_user_id_users_id_fk" FOREIGN KEY ("invited_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academy_settings" ADD CONSTRAINT "academy_settings_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academy_subscriptions" ADD CONSTRAINT "academy_subscriptions_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athletes" ADD CONSTRAINT "athletes_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athletes" ADD CONSTRAINT "athletes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athletes" ADD CONSTRAINT "athletes_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_session_id_training_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."training_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_marked_by_user_id_users_id_fk" FOREIGN KEY ("marked_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_group_id_training_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."training_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guardian_athletes" ADD CONSTRAINT "guardian_athletes_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guardian_athletes" ADD CONSTRAINT "guardian_athletes_guardian_profile_id_guardian_profiles_id_fk" FOREIGN KEY ("guardian_profile_id") REFERENCES "public"."guardian_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guardian_athletes" ADD CONSTRAINT "guardian_athletes_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guardian_profiles" ADD CONSTRAINT "guardian_profiles_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guardian_profiles" ADD CONSTRAINT "guardian_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guardian_profiles" ADD CONSTRAINT "guardian_profiles_membership_id_academy_memberships_id_fk" FOREIGN KEY ("membership_id") REFERENCES "public"."academy_memberships"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_receipts" ADD CONSTRAINT "payment_receipts_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_receipts" ADD CONSTRAINT "payment_receipts_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_receipts" ADD CONSTRAINT "payment_receipts_guardian_profile_id_guardian_profiles_id_fk" FOREIGN KEY ("guardian_profile_id") REFERENCES "public"."guardian_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_receipts" ADD CONSTRAINT "payment_receipts_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_members" ADD CONSTRAINT "platform_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_bindings" ADD CONSTRAINT "telegram_bindings_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_bindings" ADD CONSTRAINT "telegram_bindings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_groups" ADD CONSTRAINT "training_groups_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_groups" ADD CONSTRAINT "training_groups_coach_user_id_users_id_fk" FOREIGN KEY ("coach_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_sessions" ADD CONSTRAINT "training_sessions_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_sessions" ADD CONSTRAINT "training_sessions_group_id_training_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."training_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "academies_slug_unique" ON "academies" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "academies_status_idx" ON "academies" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "academy_invitations_token_unique" ON "academy_invitations" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "academy_invitations_academy_email_idx" ON "academy_invitations" USING btree ("academy_id","email","status");--> statement-breakpoint
CREATE INDEX "academy_memberships_academy_role_idx" ON "academy_memberships" USING btree ("academy_id","role","status");--> statement-breakpoint
CREATE INDEX "academy_memberships_user_idx" ON "academy_memberships" USING btree ("user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "academy_subscriptions_academy_unique" ON "academy_subscriptions" USING btree ("academy_id");--> statement-breakpoint
CREATE UNIQUE INDEX "academy_subscriptions_provider_unique" ON "academy_subscriptions" USING btree ("provider_subscription_id");--> statement-breakpoint
CREATE INDEX "athletes_academy_idx" ON "athletes" USING btree ("academy_id","is_active");--> statement-breakpoint
CREATE INDEX "attendance_academy_session_idx" ON "attendance" USING btree ("academy_id","session_id");--> statement-breakpoint
CREATE INDEX "audit_logs_academy_created_idx" ON "audit_logs" USING btree ("academy_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_actor_created_idx" ON "audit_logs" USING btree ("actor_user_id","created_at");--> statement-breakpoint
CREATE INDEX "enrollments_academy_idx" ON "enrollments" USING btree ("academy_id","is_active");--> statement-breakpoint
CREATE INDEX "guardian_athletes_guardian_idx" ON "guardian_athletes" USING btree ("academy_id","guardian_profile_id");--> statement-breakpoint
CREATE INDEX "guardian_athletes_athlete_idx" ON "guardian_athletes" USING btree ("academy_id","athlete_id");--> statement-breakpoint
CREATE UNIQUE INDEX "guardian_profiles_membership_unique" ON "guardian_profiles" USING btree ("membership_id");--> statement-breakpoint
CREATE INDEX "payment_receipts_academy_status_idx" ON "payment_receipts" USING btree ("academy_id","status","submitted_at");--> statement-breakpoint
CREATE INDEX "platform_members_role_idx" ON "platform_members" USING btree ("role");--> statement-breakpoint
CREATE INDEX "training_groups_academy_idx" ON "training_groups" USING btree ("academy_id","is_active");--> statement-breakpoint
CREATE INDEX "training_sessions_academy_date_idx" ON "training_sessions" USING btree ("academy_id","session_date");--> statement-breakpoint
CREATE INDEX "training_sessions_group_date_idx" ON "training_sessions" USING btree ("group_id","session_date");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_unique" ON "users" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "users_telegram_unique" ON "users" USING btree ("telegram_user_id");