CREATE TYPE "public"."check_in_method" AS ENUM('QR', 'MANUAL');--> statement-breakpoint
CREATE TYPE "public"."gender" AS ENUM('MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY');--> statement-breakpoint
CREATE TYPE "public"."member_status" AS ENUM('ACTIVE', 'EXPIRED', 'FROZEN', 'INACTIVE');--> statement-breakpoint
CREATE TYPE "public"."membership_status" AS ENUM('ACTIVE', 'EXPIRED', 'FROZEN', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."notification_type" AS ENUM('EXPIRING_SOON', 'EXPIRED', 'RENEWED', 'FROZEN', 'RESUMED');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('CASH');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('PAID', 'VOIDED');--> statement-breakpoint
CREATE TYPE "public"."payment_type" AS ENUM('MEMBERSHIP', 'WALK_IN');--> statement-breakpoint
CREATE TYPE "public"."plan_type" AS ENUM('MEMBERSHIP', 'WALK_IN');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('SUPER_ADMIN', 'MEMBER');--> statement-breakpoint
CREATE TABLE "attendance_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"check_in_method" "check_in_method" NOT NULL,
	"checked_in_at" timestamp with time zone DEFAULT now() NOT NULL,
	"recorded_by" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gym_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"gym_name" text DEFAULT 'GymFlow Fitness' NOT NULL,
	"gym_address" text DEFAULT '' NOT NULL,
	"gym_contact" text DEFAULT '' NOT NULL,
	"expiring_soon_days" integer DEFAULT 5 NOT NULL,
	"checkin_cooldown_minutes" integer DEFAULT 10 NOT NULL,
	"next_gym_id_sequence" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gym_settings_singleton_chk" CHECK ("gym_settings"."id" = 1),
	CONSTRAINT "gym_settings_expiring_days_chk" CHECK ("gym_settings"."expiring_soon_days" BETWEEN 3 AND 7),
	CONSTRAINT "gym_settings_cooldown_chk" CHECK ("gym_settings"."checkin_cooldown_minutes" BETWEEN 1 AND 120),
	CONSTRAINT "gym_settings_seq_chk" CHECK ("gym_settings"."next_gym_id_sequence" >= 1)
);
--> statement-breakpoint
CREATE TABLE "members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"gym_id" text NOT NULL,
	"full_name" text NOT NULL,
	"contact_number" text NOT NULL,
	"date_of_birth" date NOT NULL,
	"gender" "gender" NOT NULL,
	"photo_url" text,
	"status" "member_status" DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "members_gym_id_format_chk" CHECK ("members"."gym_id" ~ '^GYM-[0-9]{4,}$')
);
--> statement-breakpoint
CREATE TABLE "memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"status" "membership_status" DEFAULT 'ACTIVE' NOT NULL,
	"frozen_at" date,
	"frozen_remaining_days" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memberships_end_after_start_chk" CHECK ("memberships"."end_date" >= "memberships"."start_date"),
	CONSTRAINT "memberships_frozen_days_nonneg_chk" CHECK ("memberships"."frozen_remaining_days" IS NULL OR "memberships"."frozen_remaining_days" >= 0),
	CONSTRAINT "memberships_frozen_state_chk" CHECK (("memberships"."status" = 'FROZEN' AND "memberships"."frozen_at" IS NOT NULL AND "memberships"."frozen_remaining_days" IS NOT NULL) OR ("memberships"."status" <> 'FROZEN' AND "memberships"."frozen_at" IS NULL AND "memberships"."frozen_remaining_days" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" "notification_type" NOT NULL,
	"title" text NOT NULL,
	"message" text NOT NULL,
	"is_read" boolean DEFAULT false NOT NULL,
	"related_member_id" uuid,
	"dedup_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"receipt_number" text NOT NULL,
	"payment_type" "payment_type" NOT NULL,
	"member_id" uuid,
	"membership_id" uuid,
	"walk_in_log_id" uuid,
	"plan_name_snapshot" text NOT NULL,
	"amount" numeric(10, 2) NOT NULL,
	"payment_method" "payment_method" DEFAULT 'CASH' NOT NULL,
	"status" "payment_status" DEFAULT 'PAID' NOT NULL,
	"void_reason" text,
	"voided_at" timestamp with time zone,
	"paid_at" timestamp with time zone DEFAULT now() NOT NULL,
	"recorded_by" uuid NOT NULL,
	CONSTRAINT "payments_receipt_format_chk" CHECK ("payments"."receipt_number" ~ '^RCP-[0-9]{8}-[0-9]{4,}$'),
	CONSTRAINT "payments_amount_positive_chk" CHECK ("payments"."amount" > 0),
	CONSTRAINT "payments_target_fk_chk" CHECK (("payments"."payment_type" = 'MEMBERSHIP' AND "payments"."member_id" IS NOT NULL AND "payments"."membership_id" IS NOT NULL AND "payments"."walk_in_log_id" IS NULL) OR ("payments"."payment_type" = 'WALK_IN' AND "payments"."walk_in_log_id" IS NOT NULL AND "payments"."member_id" IS NULL AND "payments"."membership_id" IS NULL)),
	CONSTRAINT "payments_void_state_chk" CHECK (("payments"."status" = 'PAID' AND "payments"."void_reason" IS NULL AND "payments"."voided_at" IS NULL) OR ("payments"."status" = 'VOIDED' AND "payments"."void_reason" IS NOT NULL AND char_length(trim("payments"."void_reason")) >= 5 AND "payments"."voided_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"plan_type" "plan_type" NOT NULL,
	"price" numeric(10, 2) NOT NULL,
	"duration_days" integer,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plans_price_positive_chk" CHECK ("plans"."price" > 0),
	CONSTRAINT "plans_duration_chk" CHECK (("plans"."plan_type" = 'MEMBERSHIP' AND "plans"."duration_days" IS NOT NULL AND "plans"."duration_days" > 0) OR ("plans"."plan_type" = 'WALK_IN' AND "plans"."duration_days" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"username" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" "user_role" NOT NULL,
	"must_change_password" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "walk_in_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"guest_name" text,
	"notes" text,
	"visited_at" timestamp with time zone DEFAULT now() NOT NULL,
	"recorded_by" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "attendance_logs" ADD CONSTRAINT "attendance_logs_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_logs" ADD CONSTRAINT "attendance_logs_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_related_member_id_members_id_fk" FOREIGN KEY ("related_member_id") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_membership_id_memberships_id_fk" FOREIGN KEY ("membership_id") REFERENCES "public"."memberships"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_walk_in_log_id_walk_in_logs_id_fk" FOREIGN KEY ("walk_in_log_id") REFERENCES "public"."walk_in_logs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "walk_in_logs" ADD CONSTRAINT "walk_in_logs_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "walk_in_logs" ADD CONSTRAINT "walk_in_logs_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attendance_checked_in_at_idx" ON "attendance_logs" USING btree ("checked_in_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "attendance_member_time_idx" ON "attendance_logs" USING btree ("member_id","checked_in_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_logs_action_idx" ON "audit_logs" USING btree ("action","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_logs_entity_idx" ON "audit_logs" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "members_gym_id_uidx" ON "members" USING btree ("gym_id");--> statement-breakpoint
CREATE UNIQUE INDEX "members_user_id_uidx" ON "members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "members_status_idx" ON "members" USING btree ("status");--> statement-breakpoint
CREATE INDEX "members_full_name_idx" ON "members" USING btree ("full_name");--> statement-breakpoint
CREATE INDEX "members_created_at_idx" ON "members" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "memberships_member_status_idx" ON "memberships" USING btree ("member_id","status");--> statement-breakpoint
CREATE INDEX "memberships_status_end_date_idx" ON "memberships" USING btree ("status","end_date");--> statement-breakpoint
CREATE UNIQUE INDEX "memberships_one_live_per_member_uidx" ON "memberships" USING btree ("member_id") WHERE "memberships"."status" IN ('ACTIVE', 'FROZEN');--> statement-breakpoint
CREATE INDEX "notifications_user_read_idx" ON "notifications" USING btree ("user_id","is_read","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "notifications_related_member_idx" ON "notifications" USING btree ("related_member_id");--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_user_dedup_uidx" ON "notifications" USING btree ("user_id","dedup_key") WHERE "notifications"."dedup_key" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "payments_receipt_number_uidx" ON "payments" USING btree ("receipt_number");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_walk_in_log_uidx" ON "payments" USING btree ("walk_in_log_id");--> statement-breakpoint
CREATE INDEX "payments_paid_at_idx" ON "payments" USING btree ("paid_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "payments_status_paid_at_idx" ON "payments" USING btree ("status","paid_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "payments_member_paid_at_idx" ON "payments" USING btree ("member_id","paid_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "plans_name_uidx" ON "plans" USING btree ("name");--> statement-breakpoint
CREATE INDEX "plans_type_active_idx" ON "plans" USING btree ("plan_type","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "users_username_uidx" ON "users" USING btree ("username");--> statement-breakpoint
CREATE INDEX "users_role_idx" ON "users" USING btree ("role","is_active");--> statement-breakpoint
CREATE INDEX "walk_in_logs_visited_at_idx" ON "walk_in_logs" USING btree ("visited_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "walk_in_logs_plan_id_idx" ON "walk_in_logs" USING btree ("plan_id");