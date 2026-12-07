ALTER TYPE "public"."academy_role" ADD VALUE 'athlete' BEFORE 'viewer';--> statement-breakpoint
ALTER TABLE "athletes" ADD CONSTRAINT "athletes_user_membership_tenant_fk" FOREIGN KEY ("academy_id","user_id") REFERENCES "public"."academy_memberships"("academy_id","user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "athletes_user_idx" ON "athletes" USING btree ("academy_id","user_id");--> statement-breakpoint
ALTER TABLE "athletes" ADD CONSTRAINT "athletes_academy_user_unique" UNIQUE("academy_id","user_id");