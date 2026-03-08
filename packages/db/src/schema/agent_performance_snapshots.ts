import { pgTable, uuid, text, integer, real, timestamp, index } from "drizzle-orm/pg-core";
import { companies } from "./companies.js";
import { agents } from "./agents.js";

export const agentPerformanceSnapshots = pgTable(
  "agent_performance_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id").notNull().references(() => companies.id),
    agentId: uuid("agent_id").notNull().references(() => agents.id),
    period: text("period").notNull().default("rolling_30d"),
    tasksAssigned: integer("tasks_assigned").notNull().default(0),
    tasksCompleted: integer("tasks_completed").notNull().default(0),
    tasksCancelled: integer("tasks_cancelled").notNull().default(0),
    completionRate: real("completion_rate").notNull().default(0),
    avgCompletionMs: real("avg_completion_ms"),
    medianCompletionMs: real("median_completion_ms"),
    totalCostCents: integer("total_cost_cents").notNull().default(0),
    totalInputTokens: integer("total_input_tokens").notNull().default(0),
    totalOutputTokens: integer("total_output_tokens").notNull().default(0),
    costPerTask: real("cost_per_task"),
    totalHeartbeats: integer("total_heartbeats").notNull().default(0),
    successfulHeartbeats: integer("successful_heartbeats").notNull().default(0),
    failedHeartbeats: integer("failed_heartbeats").notNull().default(0),
    reliabilityRate: real("reliability_rate").notNull().default(0),
    overallScore: real("overall_score").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    companyAgentPeriodIdx: index("aps_company_agent_period_idx").on(
      table.companyId,
      table.agentId,
      table.period,
    ),
    companyPeriodCreatedIdx: index("aps_company_period_created_idx").on(
      table.companyId,
      table.period,
      table.createdAt,
    ),
    agentCreatedIdx: index("aps_agent_created_idx").on(table.agentId, table.createdAt),
  }),
);
