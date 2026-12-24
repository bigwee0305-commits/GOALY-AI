CREATE TABLE "check_ins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"goal_id" uuid NOT NULL,
	"task_id" uuid,
	"task_title_snapshot" varchar(160),
	"entry_type" varchar(16) NOT NULL,
	"occurred_on" date NOT NULL,
	"status" varchar(16) NOT NULL,
	"value_delta" numeric(14, 2),
	"recorded_value" numeric(14, 2),
	"note" varchar(300),
	"idempotency_key" varchar(64) NOT NULL,
	"voided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_checkins_user_idempotency" UNIQUE("user_id","idempotency_key"),
	CONSTRAINT "chk_checkins_entry_type" CHECK ("check_ins"."entry_type" IN ('cumulative', 'measurement', 'habit')),
	CONSTRAINT "chk_checkins_status" CHECK ("check_ins"."status" IN ('done', 'partial', 'skipped')),
	CONSTRAINT "chk_checkins_idempotency_nonempty" CHECK (length(btrim("check_ins"."idempotency_key")) > 0),
	CONSTRAINT "chk_checkins_no_measurement_partial" CHECK (("check_ins"."entry_type" <> 'measurement') OR ("check_ins"."status" <> 'partial')),
	CONSTRAINT "chk_checkins_cumulative_values" CHECK (("check_ins"."entry_type" <> 'cumulative') OR (("check_ins"."status" IN ('done', 'partial') AND "check_ins"."value_delta" > 0 AND "check_ins"."recorded_value" IS NULL) OR ("check_ins"."status" = 'skipped' AND "check_ins"."value_delta" IS NULL AND "check_ins"."recorded_value" IS NULL))),
	CONSTRAINT "chk_checkins_measurement_values" CHECK (("check_ins"."entry_type" <> 'measurement') OR (("check_ins"."status" = 'done' AND "check_ins"."recorded_value" IS NOT NULL AND "check_ins"."value_delta" IS NULL) OR ("check_ins"."status" = 'skipped' AND "check_ins"."recorded_value" IS NULL AND "check_ins"."value_delta" IS NULL))),
	CONSTRAINT "chk_checkins_habit_values" CHECK (("check_ins"."entry_type" <> 'habit') OR ("check_ins"."value_delta" IS NULL AND "check_ins"."recorded_value" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" varchar(120) NOT NULL,
	"description" text,
	"goal_type" varchar(24) NOT NULL,
	"metric_mode" varchar(16) NOT NULL,
	"metric_direction" varchar(16) DEFAULT 'increase' NOT NULL,
	"status" varchar(16) DEFAULT 'active' NOT NULL,
	"priority" varchar(16) DEFAULT 'medium' NOT NULL,
	"unit" varchar(32) NOT NULL,
	"start_value" numeric(14, 2) DEFAULT '0' NOT NULL,
	"target_value" numeric(14, 2) NOT NULL,
	"current_value" numeric(14, 2) DEFAULT '0' NOT NULL,
	"start_date" date NOT NULL,
	"deadline_date" date NOT NULL,
	"planning_mode" varchar(16) DEFAULT 'rule-based' NOT NULL,
	"planning_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"completed_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_goals_id_user" UNIQUE("id","user_id"),
	CONSTRAINT "chk_goals_title_nonempty" CHECK (length(btrim("goals"."title")) > 0),
	CONSTRAINT "chk_goals_unit_nonempty" CHECK (length(btrim("goals"."unit")) > 0),
	CONSTRAINT "chk_goals_type" CHECK ("goals"."goal_type" IN ('savings', 'reading', 'weight', 'language', 'running', 'business', 'custom')),
	CONSTRAINT "chk_goals_metric_mode" CHECK ("goals"."metric_mode" IN ('cumulative', 'measurement', 'habit')),
	CONSTRAINT "chk_goals_metric_direction" CHECK ("goals"."metric_direction" IN ('increase', 'decrease', 'maintain')),
	CONSTRAINT "chk_goals_status" CHECK ("goals"."status" IN ('active', 'paused', 'completed', 'archived')),
	CONSTRAINT "chk_goals_priority" CHECK ("goals"."priority" IN ('low', 'medium', 'high')),
	CONSTRAINT "chk_goals_planning_mode" CHECK ("goals"."planning_mode" IN ('rule-based', 'ai')),
	CONSTRAINT "chk_goals_dates" CHECK ("goals"."deadline_date" >= "goals"."start_date"),
	CONSTRAINT "chk_goals_maintain_measurement" CHECK (("goals"."metric_direction" <> 'maintain') OR ("goals"."metric_mode" = 'measurement')),
	CONSTRAINT "chk_goals_direction_values" CHECK ((("goals"."metric_direction" <> 'increase') OR ("goals"."target_value" > "goals"."start_value")) AND (("goals"."metric_direction" <> 'decrease') OR ("goals"."target_value" < "goals"."start_value"))),
	CONSTRAINT "chk_goals_habit_rules" CHECK (("goals"."metric_mode" <> 'habit') OR ("goals"."metric_direction" = 'increase' AND "goals"."start_value" = 0 AND "goals"."target_value" >= 1 AND "goals"."target_value" = trunc("goals"."target_value"))),
	CONSTRAINT "chk_goals_soft_delete_status" CHECK (("goals"."deleted_at" IS NULL) = ("goals"."status" <> 'archived'))
);
--> statement-breakpoint
CREATE TABLE "milestones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"goal_id" uuid NOT NULL,
	"title" varchar(140) NOT NULL,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	"target_value" numeric(14, 2),
	"target_date" date,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_milestones_id_user_goal" UNIQUE("id","user_id","goal_id"),
	CONSTRAINT "chk_milestones_title_nonempty" CHECK (length(btrim("milestones"."title")) > 0),
	CONSTRAINT "chk_milestones_status" CHECK ("milestones"."status" IN ('pending', 'in_progress', 'completed', 'skipped')),
	CONSTRAINT "chk_milestones_sort_order" CHECK ("milestones"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "reminder_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"goal_id" uuid,
	"reminder_type" varchar(32) NOT NULL,
	"scheduled_for_date" date NOT NULL,
	"slot_key" varchar(48) NOT NULL,
	"dedupe_key" varchar(180) NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"locked_by" uuid,
	"lease_expires_at" timestamp with time zone,
	"attempt_count" smallint DEFAULT 0 NOT NULL,
	"max_attempts" smallint DEFAULT 3 NOT NULL,
	"next_retry_at" timestamp with time zone,
	"telegram_message_id" bigint,
	"error_code" varchar(64),
	"error_message" varchar(255),
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_reminder_dedupe_key" UNIQUE("dedupe_key"),
	CONSTRAINT "chk_reminder_type" CHECK ("reminder_deliveries"."reminder_type" IN ('daily_digest', 'deadline_warning', 'streak_risk')),
	CONSTRAINT "chk_reminder_status" CHECK ("reminder_deliveries"."status" IN ('pending', 'processing', 'sent', 'failed', 'skipped')),
	CONSTRAINT "chk_reminder_dedupe_nonempty" CHECK (length(btrim("reminder_deliveries"."dedupe_key")) > 0),
	CONSTRAINT "chk_reminder_attempts" CHECK ("reminder_deliveries"."attempt_count" >= 0 AND "reminder_deliveries"."max_attempts" >= 1 AND "reminder_deliveries"."attempt_count" <= "reminder_deliveries"."max_attempts"),
	CONSTRAINT "chk_reminder_processing_lock" CHECK (("reminder_deliveries"."status" <> 'processing') OR ("reminder_deliveries"."locked_by" IS NOT NULL AND "reminder_deliveries"."lease_expires_at" IS NOT NULL)),
	CONSTRAINT "chk_reminder_sent_at" CHECK (("reminder_deliveries"."status" <> 'sent') OR ("reminder_deliveries"."sent_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"goal_id" uuid NOT NULL,
	"milestone_id" uuid,
	"title" varchar(160) NOT NULL,
	"recurrence_type" varchar(16) NOT NULL,
	"scheduled_weekdays" smallint[],
	"weekly_target_count" smallint,
	"due_date" date,
	"target_amount" numeric(14, 2),
	"unit" varchar(32),
	"progress_mode" varchar(16) NOT NULL,
	"status" varchar(16) DEFAULT 'active' NOT NULL,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_tasks_id_user_goal" UNIQUE("id","user_id","goal_id"),
	CONSTRAINT "chk_tasks_title_nonempty" CHECK (length(btrim("tasks"."title")) > 0),
	CONSTRAINT "chk_tasks_recurrence_type" CHECK ("tasks"."recurrence_type" IN ('once', 'daily', 'weekly')),
	CONSTRAINT "chk_tasks_progress_mode" CHECK ("tasks"."progress_mode" IN ('cumulative', 'measurement', 'habit')),
	CONSTRAINT "chk_tasks_status" CHECK ("tasks"."status" IN ('active', 'completed', 'paused', 'archived')),
	CONSTRAINT "chk_tasks_weekly_target_count" CHECK ("tasks"."weekly_target_count" IS NULL OR ("tasks"."weekly_target_count" BETWEEN 1 AND 7)),
	CONSTRAINT "chk_tasks_scheduled_weekdays" CHECK ("tasks"."scheduled_weekdays" IS NULL OR (cardinality("tasks"."scheduled_weekdays") BETWEEN 1 AND 7 AND "tasks"."scheduled_weekdays" <@ ARRAY[1,2,3,4,5,6,7]::smallint[])),
	CONSTRAINT "chk_tasks_recurrence_schedule" CHECK (("tasks"."recurrence_type" = 'once' AND "tasks"."scheduled_weekdays" IS NULL AND "tasks"."weekly_target_count" IS NULL) OR ("tasks"."recurrence_type" = 'daily' AND "tasks"."scheduled_weekdays" IS NULL AND "tasks"."weekly_target_count" IS NULL AND "tasks"."due_date" IS NULL) OR ("tasks"."recurrence_type" = 'weekly' AND "tasks"."due_date" IS NULL AND ("tasks"."scheduled_weekdays" IS NOT NULL OR "tasks"."weekly_target_count" IS NOT NULL) AND ("tasks"."scheduled_weekdays" IS NULL OR "tasks"."weekly_target_count" IS NULL OR cardinality("tasks"."scheduled_weekdays") = "tasks"."weekly_target_count"))),
	CONSTRAINT "chk_tasks_target_amount" CHECK ("tasks"."target_amount" IS NULL OR "tasks"."target_amount" > 0),
	CONSTRAINT "chk_tasks_sort_order" CHECK ("tasks"."sort_order" >= 0),
	CONSTRAINT "chk_tasks_soft_delete_status" CHECK (("tasks"."deleted_at" IS NULL) = ("tasks"."status" <> 'archived'))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"telegram_id" bigint NOT NULL,
	"first_name" varchar(128) NOT NULL,
	"username" varchar(64),
	"language_code" varchar(10) DEFAULT 'uz' NOT NULL,
	"timezone" varchar(64) DEFAULT 'Asia/Tashkent' NOT NULL,
	"reminder_enabled" boolean DEFAULT true NOT NULL,
	"reminder_time_local" varchar(5) DEFAULT '09:00' NOT NULL,
	"last_active_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_users_telegram_id" UNIQUE("telegram_id"),
	CONSTRAINT "chk_users_telegram_id_pos" CHECK ("users"."telegram_id" > 0),
	CONSTRAINT "chk_users_first_name_nonempty" CHECK (length(btrim("users"."first_name")) > 0),
	CONSTRAINT "chk_users_reminder_time_fmt" CHECK ("users"."reminder_time_local" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);
--> statement-breakpoint
ALTER TABLE "check_ins" ADD CONSTRAINT "fk_checkins_goal_user" FOREIGN KEY ("goal_id","user_id") REFERENCES "public"."goals"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "milestones" ADD CONSTRAINT "fk_milestones_goal_user" FOREIGN KEY ("goal_id","user_id") REFERENCES "public"."goals"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminder_deliveries" ADD CONSTRAINT "reminder_deliveries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_goal_user" FOREIGN KEY ("goal_id","user_id") REFERENCES "public"."goals"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_checkins_user_goal_active" ON "check_ins" USING btree ("user_id","goal_id","entry_type","occurred_on","created_at") WHERE "check_ins"."voided_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_checkins_user_date_active" ON "check_ins" USING btree ("user_id","occurred_on") WHERE "check_ins"."voided_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_checkins_task_date_active" ON "check_ins" USING btree ("user_id","task_id","occurred_on") WHERE "check_ins"."task_id" IS NOT NULL AND "check_ins"."voided_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_goals_user_active" ON "goals" USING btree ("user_id","status","deadline_date") WHERE "goals"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_goals_user_created" ON "goals" USING btree ("user_id","created_at") WHERE "goals"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_milestones_user_goal_order" ON "milestones" USING btree ("user_id","goal_id","sort_order");--> statement-breakpoint
CREATE INDEX "idx_reminder_claim" ON "reminder_deliveries" USING btree ("status","next_retry_at","created_at") WHERE "reminder_deliveries"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "idx_reminder_lease" ON "reminder_deliveries" USING btree ("lease_expires_at") WHERE "reminder_deliveries"."status" = 'processing';--> statement-breakpoint
CREATE INDEX "idx_reminder_user_date" ON "reminder_deliveries" USING btree ("user_id","scheduled_for_date");--> statement-breakpoint
CREATE INDEX "idx_tasks_user_today" ON "tasks" USING btree ("user_id","status","recurrence_type","due_date") WHERE "tasks"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_tasks_user_goal" ON "tasks" USING btree ("user_id","goal_id","sort_order") WHERE "tasks"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_users_reminders" ON "users" USING btree ("reminder_enabled","reminder_time_local","timezone") WHERE "users"."reminder_enabled" = true;