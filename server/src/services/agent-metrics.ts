import { and, desc, eq, gte, sql } from "drizzle-orm";
import type { Db } from "@paperclipai/db";
import {
  agents,
  costEvents,
  heartbeatRuns,
  issues,
  agentPerformanceSnapshots,
} from "@paperclipai/db";
import type { AgentMetricsPeriod } from "@paperclipai/shared";

function periodToDays(period: AgentMetricsPeriod): number {
  switch (period) {
    case "rolling_7d":
      return 7;
    case "rolling_30d":
      return 30;
    case "rolling_90d":
      return 90;
  }
}

function computeOverallScore(opts: {
  completionRate: number;
  reliabilityRate: number;
  costEfficiency: number;
  speedScore: number;
}): number {
  const raw =
    opts.completionRate * 0.4 +
    opts.reliabilityRate * 0.3 +
    opts.costEfficiency * 0.15 +
    opts.speedScore * 0.15;
  return Math.round(raw * 100) / 100;
}

export function agentMetricsService(db: Db) {
  return {
    scorecards: async (companyId: string, period: AgentMetricsPeriod) => {
      const days = periodToDays(period);
      const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

      // Task metrics per agent
      const taskRows = await db
        .select({
          agentId: issues.assigneeAgentId,
          agentName: agents.name,
          agentStatus: agents.status,
          tasksAssigned: sql<number>`count(*)::int`,
          tasksCompleted:
            sql<number>`count(*) filter (where ${issues.status} = 'done')::int`,
          tasksCancelled:
            sql<number>`count(*) filter (where ${issues.status} = 'cancelled')::int`,
          avgCompletionMs:
            sql<number>`avg(extract(epoch from (${issues.completedAt} - ${issues.startedAt})) * 1000) filter (where ${issues.completedAt} is not null and ${issues.startedAt} is not null)`,
        })
        .from(issues)
        .innerJoin(agents, eq(issues.assigneeAgentId, agents.id))
        .where(
          and(
            eq(issues.companyId, companyId),
            sql`${issues.assigneeAgentId} is not null`,
            gte(issues.createdAt, cutoff),
          ),
        )
        .groupBy(issues.assigneeAgentId, agents.name, agents.status);

      // Heartbeat metrics per agent
      const heartbeatRows = await db
        .select({
          agentId: heartbeatRuns.agentId,
          totalHeartbeats: sql<number>`count(*)::int`,
          successfulHeartbeats:
            sql<number>`count(*) filter (where ${heartbeatRuns.status} = 'done')::int`,
          failedHeartbeats:
            sql<number>`count(*) filter (where ${heartbeatRuns.status} = 'error')::int`,
        })
        .from(heartbeatRuns)
        .where(
          and(eq(heartbeatRuns.companyId, companyId), gte(heartbeatRuns.createdAt, cutoff)),
        )
        .groupBy(heartbeatRuns.agentId);

      // Cost metrics per agent
      const costRows = await db
        .select({
          agentId: costEvents.agentId,
          totalCostCents: sql<number>`coalesce(sum(${costEvents.costCents}), 0)::int`,
          totalInputTokens: sql<number>`coalesce(sum(${costEvents.inputTokens}), 0)::int`,
          totalOutputTokens: sql<number>`coalesce(sum(${costEvents.outputTokens}), 0)::int`,
        })
        .from(costEvents)
        .where(
          and(eq(costEvents.companyId, companyId), gte(costEvents.occurredAt, cutoff)),
        )
        .groupBy(costEvents.agentId);

      const heartbeatMap = new Map(heartbeatRows.map((r) => [r.agentId, r]));
      const costMap = new Map(costRows.map((r) => [r.agentId, r]));

      // Compute global max cost to normalize cost efficiency
      const maxCostPerTask = taskRows.reduce((max, row) => {
        const cost = costMap.get(row.agentId!);
        if (!cost || row.tasksCompleted === 0) return max;
        const cpt = cost.totalCostCents / row.tasksCompleted;
        return Math.max(max, cpt);
      }, 0);

      // 24-hour baseline for speed normalization
      const speedBaselineMs = 24 * 60 * 60 * 1000;

      return taskRows.map((row) => {
        const hb = heartbeatMap.get(row.agentId!) ?? {
          totalHeartbeats: 0,
          successfulHeartbeats: 0,
          failedHeartbeats: 0,
        };
        const cost = costMap.get(row.agentId!) ?? {
          totalCostCents: 0,
          totalInputTokens: 0,
          totalOutputTokens: 0,
        };

        const completionRate =
          row.tasksAssigned > 0 ? row.tasksCompleted / row.tasksAssigned : 0;
        const reliabilityRate =
          hb.totalHeartbeats > 0 ? hb.successfulHeartbeats / hb.totalHeartbeats : 1;
        const costPerTask =
          row.tasksCompleted > 0 ? cost.totalCostCents / row.tasksCompleted : null;

        // Cost efficiency: lower cost = higher score (inverted, normalized)
        const costEfficiency =
          maxCostPerTask > 0 && costPerTask !== null
            ? 1 - costPerTask / maxCostPerTask
            : 1;

        // Speed score: faster than baseline = higher score
        const avgMs = row.avgCompletionMs ? Number(row.avgCompletionMs) : null;
        const speedScore =
          avgMs !== null ? Math.min(1, speedBaselineMs / avgMs) : 0.5;

        const overallScore = computeOverallScore({
          completionRate,
          reliabilityRate,
          costEfficiency,
          speedScore,
        });

        return {
          agentId: row.agentId!,
          agentName: row.agentName!,
          agentStatus: row.agentStatus!,
          period,
          tasksAssigned: row.tasksAssigned,
          tasksCompleted: row.tasksCompleted,
          tasksCancelled: row.tasksCancelled,
          completionRate: Math.round(completionRate * 10000) / 10000,
          avgCompletionMs: avgMs,
          totalCostCents: cost.totalCostCents,
          totalInputTokens: cost.totalInputTokens,
          totalOutputTokens: cost.totalOutputTokens,
          costPerTask,
          totalHeartbeats: hb.totalHeartbeats,
          successfulHeartbeats: hb.successfulHeartbeats,
          failedHeartbeats: hb.failedHeartbeats,
          reliabilityRate: Math.round(reliabilityRate * 10000) / 10000,
          overallScore,
        };
      });
    },

    snapshot: async (
      companyId: string,
      agentId: string,
      period: AgentMetricsPeriod,
    ) => {
      const scorecards = await agentMetricsService(db).scorecards(companyId, period);
      const card = scorecards.find((s) => s.agentId === agentId);
      if (!card) {
        return db
          .insert(agentPerformanceSnapshots)
          .values({
            companyId,
            agentId,
            period,
            tasksAssigned: 0,
            tasksCompleted: 0,
            tasksCancelled: 0,
            completionRate: 0,
            avgCompletionMs: null,
            medianCompletionMs: null,
            totalCostCents: 0,
            totalInputTokens: 0,
            totalOutputTokens: 0,
            costPerTask: null,
            totalHeartbeats: 0,
            successfulHeartbeats: 0,
            failedHeartbeats: 0,
            reliabilityRate: 0,
            overallScore: 0,
          })
          .returning()
          .then((rows) => rows[0]);
      }

      return db
        .insert(agentPerformanceSnapshots)
        .values({
          companyId,
          agentId,
          period,
          tasksAssigned: card.tasksAssigned,
          tasksCompleted: card.tasksCompleted,
          tasksCancelled: card.tasksCancelled,
          completionRate: card.completionRate,
          avgCompletionMs: card.avgCompletionMs,
          medianCompletionMs: null,
          totalCostCents: card.totalCostCents,
          totalInputTokens: card.totalInputTokens,
          totalOutputTokens: card.totalOutputTokens,
          costPerTask: card.costPerTask,
          totalHeartbeats: card.totalHeartbeats,
          successfulHeartbeats: card.successfulHeartbeats,
          failedHeartbeats: card.failedHeartbeats,
          reliabilityRate: card.reliabilityRate,
          overallScore: card.overallScore,
        })
        .returning()
        .then((rows) => rows[0]);
    },

    history: async (
      companyId: string,
      agentId: string,
      period: AgentMetricsPeriod,
      limit = 30,
    ) => {
      return db
        .select()
        .from(agentPerformanceSnapshots)
        .where(
          and(
            eq(agentPerformanceSnapshots.companyId, companyId),
            eq(agentPerformanceSnapshots.agentId, agentId),
            eq(agentPerformanceSnapshots.period, period),
          ),
        )
        .orderBy(desc(agentPerformanceSnapshots.createdAt))
        .limit(limit);
    },
  };
}
