CREATE TYPE "public"."enrollment_status" AS ENUM('active', 'paused', 'ended');--> statement-breakpoint
ALTER TYPE "public"."telegram_flow_step" ADD VALUE 'select_billing_period' BEFORE 'select_payment_method';--> statement-breakpoint
ALTER TABLE "enrollments" DROP CONSTRAINT "enrollments_academy_athlete_group_unique";--> statement-breakpoint
DROP INDEX "enrollments_academy_idx";--> statement-breakpoint
ALTER TABLE "enrollments" ADD COLUMN "status" "enrollment_status" DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "enrollments" ADD COLUMN "paused_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "enrollments" ADD COLUMN "ended_at" date;--> statement-breakpoint
UPDATE "enrollments" SET "status" = CASE WHEN "is_active" THEN 'active'::"enrollment_status" ELSE 'paused'::"enrollment_status" END;--> statement-breakpoint
ALTER TABLE "guardian_athletes" ADD COLUMN "is_active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "guardian_athletes" ADD COLUMN "unlinked_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "enrollments_one_open_per_athlete_group_unique" ON "enrollments" USING btree ("academy_id","athlete_id","group_id") WHERE "enrollments"."status" in ('active', 'paused');--> statement-breakpoint
CREATE INDEX "enrollments_academy_idx" ON "enrollments" USING btree ("academy_id","status");--> statement-breakpoint
ALTER TABLE "enrollments" DROP COLUMN "is_active";
