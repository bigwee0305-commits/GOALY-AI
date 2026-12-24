-- PostgreSQL 15+ column-list composite Foreign Keys (ownership + safe SET NULL)
ALTER TABLE "tasks"
  ADD CONSTRAINT "fk_tasks_milestone_scope"
  FOREIGN KEY ("milestone_id", "user_id", "goal_id")
  REFERENCES "public"."milestones"("id", "user_id", "goal_id")
  ON DELETE SET NULL ("milestone_id")
  ON UPDATE NO ACTION;
--> statement-breakpoint
ALTER TABLE "check_ins"
  ADD CONSTRAINT "fk_checkins_task_scope"
  FOREIGN KEY ("task_id", "user_id", "goal_id")
  REFERENCES "public"."tasks"("id", "user_id", "goal_id")
  ON DELETE SET NULL ("task_id")
  ON UPDATE NO ACTION;
--> statement-breakpoint
ALTER TABLE "reminder_deliveries"
  ADD CONSTRAINT "fk_reminder_deliveries_goal_scope"
  FOREIGN KEY ("goal_id", "user_id")
  REFERENCES "public"."goals"("id", "user_id")
  ON DELETE SET NULL ("goal_id")
  ON UPDATE NO ACTION;
--> statement-breakpoint

-- Automatic updated_at maintenance trigger function
CREATE OR REPLACE FUNCTION "public"."set_updated_at"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "trg_users_set_updated_at"
  BEFORE UPDATE ON "public"."users"
  FOR EACH ROW
  EXECUTE FUNCTION "public"."set_updated_at"();
--> statement-breakpoint
CREATE TRIGGER "trg_goals_set_updated_at"
  BEFORE UPDATE ON "public"."goals"
  FOR EACH ROW
  EXECUTE FUNCTION "public"."set_updated_at"();
--> statement-breakpoint
CREATE TRIGGER "trg_milestones_set_updated_at"
  BEFORE UPDATE ON "public"."milestones"
  FOR EACH ROW
  EXECUTE FUNCTION "public"."set_updated_at"();
--> statement-breakpoint
CREATE TRIGGER "trg_tasks_set_updated_at"
  BEFORE UPDATE ON "public"."tasks"
  FOR EACH ROW
  EXECUTE FUNCTION "public"."set_updated_at"();
--> statement-breakpoint
CREATE TRIGGER "trg_check_ins_set_updated_at"
  BEFORE UPDATE ON "public"."check_ins"
  FOR EACH ROW
  EXECUTE FUNCTION "public"."set_updated_at"();
--> statement-breakpoint
CREATE TRIGGER "trg_reminder_deliveries_set_updated_at"
  BEFORE UPDATE ON "public"."reminder_deliveries"
  FOR EACH ROW
  EXECUTE FUNCTION "public"."set_updated_at"();
