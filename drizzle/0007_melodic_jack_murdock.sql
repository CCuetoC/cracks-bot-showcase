ALTER TABLE "users" ADD COLUMN "neon_auth_user_id" varchar(255);--> statement-breakpoint
CREATE UNIQUE INDEX "users_neon_auth_user_unique" ON "users" USING btree ("neon_auth_user_id");