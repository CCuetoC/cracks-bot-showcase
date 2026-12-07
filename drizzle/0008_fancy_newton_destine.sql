CREATE TYPE "public"."schedule_exception_type" AS ENUM('cancelled', 'rescheduled');--> statement-breakpoint
CREATE TABLE "schedule_exceptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"academy_id" uuid NOT NULL,
	"schedule_id" uuid NOT NULL,
	"exception_date" date NOT NULL,
	"type" "schedule_exception_type" NOT NULL,
	"replacement_date" date,
	"start_time" time,
	"end_time" time,
	"location" varchar(160),
	"reason" text,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schedule_exceptions_academy_schedule_date_unique" UNIQUE("academy_id","schedule_id","exception_date")
);
--> statement-breakpoint
ALTER TABLE "academy_invitations" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "schedule_exceptions" ADD CONSTRAINT "schedule_exceptions_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_exceptions" ADD CONSTRAINT "schedule_exceptions_schedule_id_training_group_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."training_group_schedules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_exceptions" ADD CONSTRAINT "schedule_exceptions_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_exceptions" ADD CONSTRAINT "schedule_exceptions_schedule_tenant_fk" FOREIGN KEY ("academy_id","schedule_id") REFERENCES "public"."training_group_schedules"("academy_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "schedule_exceptions_academy_date_idx" ON "schedule_exceptions" USING btree ("academy_id","exception_date");