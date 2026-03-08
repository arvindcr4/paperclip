CREATE TABLE IF NOT EXISTS "agent_performance_snapshots" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "agent_id" uuid NOT NULL,
  "period" text NOT NULL DEFAULT 'rolling_30d',
  "tasks_assigned" integer NOT NULL DEFAULT 0,
  "tasks_completed" integer NOT NULL DEFAULT 0,
  "tasks_cancelled" integer NOT NULL DEFAULT 0,
  "completion_rate" real NOT NULL DEFAULT 0,
  "avg_completion_ms" real,
  "median_completion_ms" real,
  "total_cost_cents" integer NOT NULL DEFAULT 0,
  "total_input_tokens" integer NOT NULL DEFAULT 0,
  "total_output_tokens" integer NOT NULL DEFAULT 0,
  "cost_per_task" real,
  "total_heartbeats" integer NOT NULL DEFAULT 0,
  "successful_heartbeats" integer NOT NULL DEFAULT 0,
  "failed_heartbeats" integer NOT NULL DEFAULT 0,
  "reliability_rate" real NOT NULL DEFAULT 0,
  "overall_score" real NOT NULL DEFAULT 0,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

DO $$ BEGIN
  ALTER TABLE "agent_performance_snapshots"
    ADD CONSTRAINT "agent_performance_snapshots_company_id_companies_id_fk"
    FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
    ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "agent_performance_snapshots"
    ADD CONSTRAINT "agent_performance_snapshots_agent_id_agents_id_fk"
    FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id")
    ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

CREATE INDEX IF NOT EXISTS "aps_company_agent_period_idx"
  ON "agent_performance_snapshots" USING btree ("company_id","agent_id","period");
CREATE INDEX IF NOT EXISTS "aps_company_period_created_idx"
  ON "agent_performance_snapshots" USING btree ("company_id","period","created_at");
CREATE INDEX IF NOT EXISTS "aps_agent_created_idx"
  ON "agent_performance_snapshots" USING btree ("agent_id","created_at");
