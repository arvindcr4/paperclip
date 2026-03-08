/**
 * High-level Slack notification service. Subscribes to live events and
 * translates them into Slack messages via the formatter, then posts via
 * the client.  Also exposes helpers for the daily summary scheduler and
 * the /paperclip-status slash command.
 */

import type { Db } from "@paperclipai/db";
import { and, eq, gte, sql } from "drizzle-orm";
import { agents, companies, costEvents, heartbeatRuns, issues } from "@paperclipai/db";
import type { LiveEvent } from "@paperclipai/shared";
import { logger } from "../middleware/logger.js";
import { dashboardService } from "../services/dashboard.js";
import { subscribeCompanyLiveEvents } from "../services/live-events.js";
import { postToWebhook } from "./slack-client.js";
import type { SlackConfig } from "./slack-config.js";
import {
  formatBudgetAlert,
  formatDailySummary,
  formatStatus,
  formatTaskCompleted,
  type StatusPayload,
  type DailySummaryAgent,
} from "./slack-formatter.js";

// ── Internal state ───────────────────────────────────────────────────

const subscribedCompanies = new Set<string>();
let dailySummaryTimer: ReturnType<typeof setInterval> | null = null;

// ── Event listener ───────────────────────────────────────────────────

function handleLiveEvent(
  config: SlackConfig,
  db: Db,
  event: LiveEvent,
): void {
  if (!config.webhookUrl) return;
  const webhookUrl = config.webhookUrl;

  // Fire-and-forget — we log errors but never block the event bus.
  void (async () => {
    try {
      await dispatchEvent(webhookUrl, db, event);
    } catch (err) {
      logger.error({ err, eventType: event.type, companyId: event.companyId }, "slack-notifier: dispatch error");
    }
  })();
}

async function dispatchEvent(webhookUrl: string, db: Db, event: LiveEvent): Promise<void> {
  if (event.type === "heartbeat.run.status") {
    const payload = event.payload as Record<string, unknown>;
    const status = payload.status as string | undefined;
    if (status === "succeeded" || status === "failed") {
      await onTaskCompleted(webhookUrl, db, event.companyId, payload);
    }
  }

  if (event.type === "agent.status") {
    const payload = event.payload as Record<string, unknown>;
    if (payload.status === "paused" && payload.reason === "budget_exceeded") {
      await onBudgetExceeded(webhookUrl, db, event.companyId, payload);
    }
  }
}

async function onTaskCompleted(
  webhookUrl: string,
  db: Db,
  companyId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const agentId = payload.agentId as string | undefined;
  const runId = payload.runId as string | undefined;

  const [agentRow] = agentId
    ? await db.select().from(agents).where(eq(agents.id, agentId))
    : [];
  const [companyRow] = await db
    .select()
    .from(companies)
    .where(eq(companies.id, companyId));

  // Attempt to find the related issue title
  let taskTitle = "Unknown task";
  let taskIdentifier = "";
  if (runId) {
    const runIssues = await db
      .select({ title: issues.title, identifier: issues.identifier })
      .from(issues)
      .where(
        sql`${issues.id}::text IN (
          SELECT entity_id FROM activity_log
          WHERE run_id = ${runId}
            AND entity_type = 'issue'
        )`,
      )
      .limit(1);
    if (runIssues[0]) {
      taskTitle = runIssues[0].title;
      taskIdentifier = runIssues[0].identifier ?? "";
    }
  }

  const startedAt = payload.startedAt as string | undefined;
  const finishedAt = payload.finishedAt as string | undefined;
  const durationMs =
    startedAt && finishedAt
      ? new Date(finishedAt).getTime() - new Date(startedAt).getTime()
      : undefined;

  const message = formatTaskCompleted({
    agentName: agentRow?.name ?? "Unknown",
    agentRole: agentRow?.role ?? "general",
    taskTitle,
    taskIdentifier,
    status: (payload.status as string) ?? "unknown",
    companyName: companyRow?.name ?? companyId,
    durationMs,
  });

  const result = await postToWebhook(webhookUrl, message);
  if (!result.ok) {
    logger.warn({ error: result.error, companyId }, "slack-notifier: task-completed post failed");
  }
}

async function onBudgetExceeded(
  webhookUrl: string,
  db: Db,
  companyId: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const agentId = payload.agentId as string | undefined;
  if (!agentId) return;

  const [agentRow] = await db
    .select()
    .from(agents)
    .where(eq(agents.id, agentId));
  const [companyRow] = await db
    .select()
    .from(companies)
    .where(eq(companies.id, companyId));

  if (!agentRow) return;

  const message = formatBudgetAlert({
    agentName: agentRow.name,
    agentId,
    spentCents: agentRow.spentMonthlyCents,
    budgetCents: agentRow.budgetMonthlyCents,
    companyName: companyRow?.name ?? companyId,
  });

  const result = await postToWebhook(webhookUrl, message);
  if (!result.ok) {
    logger.warn({ error: result.error, companyId }, "slack-notifier: budget-alert post failed");
  }
}

// ── Public API ───────────────────────────────────────────────────────

/**
 * Subscribe to live events for a company so Slack gets notified.
 * Idempotent — calling multiple times for the same company is safe.
 */
export function subscribeCompany(config: SlackConfig, db: Db, companyId: string): void {
  if (!config.enabled || subscribedCompanies.has(companyId)) return;
  subscribedCompanies.add(companyId);
  subscribeCompanyLiveEvents(companyId, (event) => handleLiveEvent(config, db, event));
  logger.info({ companyId }, "slack-notifier: subscribed to company events");
}

/**
 * Generate and post a daily summary for a given company.
 */
export async function postDailySummary(
  config: SlackConfig,
  db: Db,
  companyId: string,
): Promise<void> {
  if (!config.webhookUrl) return;

  const [companyRow] = await db
    .select()
    .from(companies)
    .where(eq(companies.id, companyId));
  if (!companyRow) return;

  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // Agent-level breakdown
  const agentRows = await db
    .select({
      name: agents.name,
      status: agents.status,
    })
    .from(agents)
    .where(
      and(
        eq(agents.companyId, companyId),
        sql`${agents.status} != 'terminated'`,
      ),
    );

  const costRows = await db
    .select({
      agentId: costEvents.agentId,
      totalCents: sql<number>`coalesce(sum(${costEvents.costCents}), 0)::int`,
    })
    .from(costEvents)
    .where(
      and(
        eq(costEvents.companyId, companyId),
        gte(costEvents.occurredAt, dayStart),
      ),
    )
    .groupBy(costEvents.agentId);

  const completedRuns = await db
    .select({
      agentId: heartbeatRuns.agentId,
      count: sql<number>`count(*)::int`,
    })
    .from(heartbeatRuns)
    .where(
      and(
        eq(heartbeatRuns.companyId, companyId),
        eq(heartbeatRuns.status, "succeeded"),
        gte(heartbeatRuns.finishedAt, dayStart),
      ),
    )
    .groupBy(heartbeatRuns.agentId);

  const costByAgent = new Map(costRows.map((r) => [r.agentId, Number(r.totalCents)]));
  const runsByAgent = new Map(completedRuns.map((r) => [r.agentId, Number(r.count)]));

  const summaryAgents: DailySummaryAgent[] = agentRows.map((a) => {
    // We need the agent ID to look up costs/runs, but we only selected
    // name and status. Use a sub-query approach instead — match by name
    // is not reliable. Re-query with id:
    return {
      name: a.name,
      status: a.status,
      tasksCompleted: 0,
      costCents: 0,
    };
  });

  // Re-fetch with IDs for proper mapping
  const agentsWithId = await db
    .select({ id: agents.id, name: agents.name, status: agents.status })
    .from(agents)
    .where(
      and(
        eq(agents.companyId, companyId),
        sql`${agents.status} != 'terminated'`,
      ),
    );

  const mappedAgents: DailySummaryAgent[] = agentsWithId.map((a) => ({
    name: a.name,
    status: a.status,
    tasksCompleted: runsByAgent.get(a.id) ?? 0,
    costCents: costByAgent.get(a.id) ?? 0,
  }));

  const totalTasksCompleted = [...runsByAgent.values()].reduce((sum, n) => sum + n, 0);
  const totalCostCents = [...costByAgent.values()].reduce((sum, n) => sum + n, 0);

  const message = formatDailySummary({
    companyName: companyRow.name,
    date: dayStart.toISOString().slice(0, 10),
    totalTasksCompleted,
    totalCostCents,
    budgetCents: companyRow.budgetMonthlyCents,
    agents: mappedAgents,
  });

  const result = await postToWebhook(config.webhookUrl, message);
  if (!result.ok) {
    logger.warn({ error: result.error, companyId }, "slack-notifier: daily-summary post failed");
  }
}

/**
 * Build a status payload suitable for the /paperclip-status slash command.
 */
export async function buildStatusPayload(
  db: Db,
  companyId: string,
): Promise<StatusPayload | null> {
  const [companyRow] = await db
    .select()
    .from(companies)
    .where(eq(companies.id, companyId));
  if (!companyRow) return null;

  const svc = dashboardService(db);
  const summary = await svc.summary(companyId);

  return {
    companyName: companyRow.name,
    agents: summary.agents,
    tasks: summary.tasks,
    costs: summary.costs,
    pendingApprovals: summary.pendingApprovals,
    staleTasks: summary.staleTasks,
  };
}

/**
 * Start the daily summary scheduler. Fires once per hour and checks
 * whether it matches the configured hour (UTC).
 */
export function startDailySummaryScheduler(
  config: SlackConfig,
  db: Db,
  companyIds: string[],
): void {
  if (!config.enabled || dailySummaryTimer) return;

  const intervalMs = 60 * 60 * 1000; // 1 hour
  let lastFiredDate = "";

  dailySummaryTimer = setInterval(() => {
    const now = new Date();
    const todayKey = now.toISOString().slice(0, 10);
    if (now.getUTCHours() === config.dailySummaryHourUtc && lastFiredDate !== todayKey) {
      lastFiredDate = todayKey;
      for (const companyId of companyIds) {
        void postDailySummary(config, db, companyId).catch((err) => {
          logger.error({ err, companyId }, "slack-notifier: daily-summary scheduler error");
        });
      }
    }
  }, intervalMs);

  // Prevent the timer from keeping the process alive
  if (dailySummaryTimer && typeof dailySummaryTimer === "object" && "unref" in dailySummaryTimer) {
    dailySummaryTimer.unref();
  }

  logger.info(
    { hour: config.dailySummaryHourUtc, companies: companyIds.length },
    "slack-notifier: daily summary scheduler started",
  );
}

/**
 * Stop the daily summary scheduler (for graceful shutdown / tests).
 */
export function stopDailySummaryScheduler(): void {
  if (dailySummaryTimer) {
    clearInterval(dailySummaryTimer);
    dailySummaryTimer = null;
  }
}
