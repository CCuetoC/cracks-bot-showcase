CREATE TABLE "training_group_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"academy_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"day_of_week" integer NOT NULL,
	"start_time" time NOT NULL,
	"end_time" time NOT NULL,
	"location" varchar(160) NOT NULL,
	"effective_from" date DEFAULT CURRENT_DATE NOT NULL,
	"effective_until" date,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "training_group_schedules_group_time_unique" UNIQUE("academy_id","group_id","day_of_week","start_time","effective_from"),
	CONSTRAINT "training_group_schedules_academy_id_unique" UNIQUE("academy_id","id"),
	CONSTRAINT "training_group_schedules_weekday_range_check" CHECK ("training_group_schedules"."day_of_week" between 1 and 7),
	CONSTRAINT "training_group_schedules_time_range_check" CHECK ("training_group_schedules"."start_time" < "training_group_schedules"."end_time")
);
--> statement-breakpoint
ALTER TABLE "training_sessions" ADD COLUMN "schedule_id" uuid;--> statement-breakpoint
ALTER TABLE "training_group_schedules" ADD CONSTRAINT "training_group_schedules_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_group_schedules" ADD CONSTRAINT "training_group_schedules_group_id_training_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."training_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_group_schedules" ADD CONSTRAINT "training_group_schedules_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_group_schedules" ADD CONSTRAINT "training_group_schedules_group_tenant_fk" FOREIGN KEY ("academy_id","group_id") REFERENCES "public"."training_groups"("academy_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "training_group_schedules_academy_day_idx" ON "training_group_schedules" USING btree ("academy_id","day_of_week","is_active");--> statement-breakpoint
CREATE INDEX "training_group_schedules_group_day_idx" ON "training_group_schedules" USING btree ("group_id","day_of_week","is_active");--> statement-breakpoint
ALTER TABLE "training_sessions" ADD CONSTRAINT "training_sessions_schedule_id_training_group_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."training_group_schedules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "training_sessions_schedule_date_idx" ON "training_sessions" USING btree ("academy_id","schedule_id","session_date");--> statement-breakpoint
ALTER TABLE "training_sessions" ADD CONSTRAINT "training_sessions_academy_schedule_date_unique" UNIQUE("academy_id","schedule_id","session_date");