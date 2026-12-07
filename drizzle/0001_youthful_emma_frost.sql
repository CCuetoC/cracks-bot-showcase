CREATE TYPE "public"."telegram_flow_status" AS ENUM('active', 'completed', 'cancelled', 'expired');--> statement-breakpoint
CREATE TYPE "public"."telegram_flow_step" AS ENUM('select_academy', 'select_athlete', 'select_payment_method', 'select_amount', 'awaiting_voucher', 'confirming_voucher');--> statement-breakpoint
CREATE TYPE "public"."telegram_flow_type" AS ENUM('payment_submission');--> statement-breakpoint
CREATE TABLE "telegram_flow_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"academy_id" uuid,
	"user_id" uuid,
	"guardian_profile_id" uuid,
	"athlete_id" uuid,
	"telegram_user_id" varchar(64) NOT NULL,
	"chat_id" varchar(64) NOT NULL,
	"flow" "telegram_flow_type" DEFAULT 'payment_submission' NOT NULL,
	"step" "telegram_flow_step" DEFAULT 'select_academy' NOT NULL,
	"status" "telegram_flow_status" DEFAULT 'active' NOT NULL,
	"billing_period" varchar(7),
	"declared_amount" numeric(10, 2),
	"payment_method" "payment_method",
	"telegram_file_id" varchar(256),
	"telegram_file_mime_type" varchar(100),
	"metadata" jsonb,
	"expires_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "telegram_flow_sessions" ADD CONSTRAINT "telegram_flow_sessions_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_flow_sessions" ADD CONSTRAINT "telegram_flow_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_flow_sessions" ADD CONSTRAINT "telegram_flow_sessions_guardian_profile_id_guardian_profiles_id_fk" FOREIGN KEY ("guardian_profile_id") REFERENCES "public"."guardian_profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_flow_sessions" ADD CONSTRAINT "telegram_flow_sessions_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "telegram_flow_sessions_active_chat_idx" ON "telegram_flow_sessions" USING btree ("telegram_user_id","chat_id","status","expires_at");--> statement-breakpoint
CREATE INDEX "telegram_flow_sessions_academy_idx" ON "telegram_flow_sessions" USING btree ("academy_id","status");