import { and, eq, gte, ne, sql } from "drizzle-orm";
import type { Db } from "@paperclipai/db";
import { agents, companies, costEvents, issues } from "@paperclipai/db";
import type {
  CompanyHealthReport,
  HealthCheckEntry,
  HealthCheckStatus,
} from "@paperclipai/shared";
import { notFound } from "../errors.js";

/** Agents that have not sent a heartbeat within this window are considered unresponsive. */
const HEARTBEAT_STALE_MINUTES = 15;

/** Issues in_progress longer than this are flagged as stale. */
const STALE_TASK_HOURS = 1;

/** Budget utilization thresholds. */
const BUDGET_WARN_PERCENT = 80;
const BUDGET_RED_PERCENT = 100;

function worstStatus(statuses: HealthCheckStatus[]): HealthCheckStatus {
  if (statuses.includes("red")) return "red";
  if (statuses.includes("yellow")) return "yellow";
  return "green";
}

export function healthCheckService(db: Db) {
  return {
    check: async (companyId: string): Promise<CompanyHealthReport> => {
      const company = await db
        .select()
        .from(companies)
        .where(eq(companies.id, companyId))
        .then((rows) => rows[0] ?? null);

      if (!company) throw notFound("Company not found");

      const [
        heartbeatCheck,
        budgetCheck,
        staleTaskCheck,
        databaseCheck,
        apiKeyCheck,
      ] = await Promise.all([
        checkAgentHeartbeats(db, companyId),
        checkBudget(db, companyId, company),
        checkStaleTasks(db, companyId),
        checkDatabase(db),
        checkApiKeys(db, companyId),
      ]);

      const overallStatus = worstStatus([
        heartbeatCheck.entry.status,
        budgetCheck.entry.status,
        staleTaskCheck.entry.status,
        databaseCheck.entry.status,
        apiKeyCheck.entry.status,
      ]);

      return {
        companyId,
        overallStatus,
        checkedAt: new Date().toISOString(),
        checks: {
          agentHeartbeats: heartbeatCheck.entry,
          budget: budgetCheck.entry,
          staleTasks: staleTaskCheck.entry,
          database: databaseCheck.entry,
          apiKeys: apiKeyCheck.entry,
        },
        summary: {
          totalAgents: heartbeatCheck.totalAgents,
          respondingAgents: heartbeatCheck.respondingAgents,
          unresponsiveAgents: heartbeatCheck.unresponsiveAgents,
          budgetUsedPercent: budgetCheck.usedPercent,
          staleTaskCount: staleTaskCheck.staleCount,
          agentsWithInvalidKeys: apiKeyCheck.agentsWithoutKeys,
        },
      };
    },
  };
}

async function checkAgentHeartbeats(
  db: Db,
  companyId: string,
): Promise<{
  entry: HealthCheckEntry;
  totalAgents: number;
  respondingAgents: number;
  unresponsiveAgents: number;
}> {
  const activeAgents = await db
    .select({
      id: agents.id,
      name: agents.name,
      status: agents.status,
      lastHeartbeatAt: agents.lastHeartbeatAt,
    })
    .from(agents)
    .where(
      and(
        eq(agents.companyId, companyId),
        ne(agents.status, "terminated"),
        ne(agents.status, "paused"),
        ne(agents.status, "pending_approval"),
      ),
    );

  const totalAgents = activeAgents.length;

  if (totalAgents === 0) {
    return {
      entry: {
        name: "Agent Heartbeats",
        status: "green",
        message: "No active agents to monitor",
      },
      totalAgents: 0,
      respondingAgents: 0,
      unresponsiveAgents: 0,
    };
  }

  const heartbeatCutoff = new Date(
    Date.now() - HEARTBEAT_STALE_MINUTES * 60 * 1000,
  );

  const unresponsive = activeAgents.filter(
    (agent) =>
      !agent.lastHeartbeatAt || agent.lastHeartbeatAt < heartbeatCutoff,
  );

  const respondingAgents = totalAgents - unresponsive.length;
  const unresponsiveAgents = unresponsive.length;

  let status: HealthCheckStatus = "green";
  let message = `All ${totalAgents} active agents responding`;

  if (unresponsiveAgents > 0 && unresponsiveAgents < totalAgents) {
    status = "yellow";
    message = `${unresponsiveAgents} of ${totalAgents} active agents not responding`;
  } else if (unresponsiveAgents === totalAgents) {
    status = "red";
    message = `None of ${totalAgents} active agents responding`;
  }

  const details: Record<string, unknown> = {};
  if (unresponsive.length > 0) {
    details.unresponsiveAgents = unresponsive.map((a) => ({
      id: a.id,
      name: a.name,
      lastHeartbeatAt: a.lastHeartbeatAt?.toISOString() ?? null,
    }));
  }

  return {
    entry: {
      name: "Agent Heartbeats",
      status,
      message,
      ...(Object.keys(details).length > 0 ? { details } : {}),
    },
    totalAgents,
    respondingAgents,
    unresponsiveAgents,
  };
}

async function checkBudget(
  db: Db,
  companyId: string,
  company: { budgetMonthlyCents: number; spentMonthlyCents: number },
): Promise<{ entry: HealthCheckEntry; usedPercent: number }> {
  if (company.budgetMonthlyCents <= 0) {
    return {
      entry: {
        name: "Budget",
        status: "green",
        message: "No budget limit configured",
      },
      usedPercent: 0,
    };
  }

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const [{ total }] = await db
    .select({
      total: sql<number>`coalesce(sum(${costEvents.costCents}), 0)::int`,
    })
    .from(costEvents)
    .where(
      and(
        eq(costEvents.companyId, companyId),
        gte(costEvents.occurredAt, monthStart),
      ),
    );

  const spentCents = Number(total);
  const usedPercent =
    company.budgetMonthlyCents > 0
      ? Number(((spentCents / company.budgetMonthlyCents) * 100).toFixed(2))
      : 0;

  let status: HealthCheckStatus = "green";
  let message = `Budget utilization at ${usedPercent}%`;

  if (usedPercent >= BUDGET_RED_PERCENT) {
    status = "red";
    message = `Budget exhausted (${usedPercent}% used)`;
  } else if (usedPercent >= BUDGET_WARN_PERCENT) {
    status = "yellow";
    message = `Budget nearing limit (${usedPercent}% used)`;
  }

  return {
    entry: {
      name: "Budget",
      status,
      message,
      details: {
        budgetMonthlyCents: company.budgetMonthlyCents,
        spentMonthlyCents: spentCents,
        usedPercent,
      },
    },
    usedPercent,
  };
}

async function checkStaleTasks(
  db: Db,
  companyId: string,
): Promise<{ entry: HealthCheckEntry; staleCount: number }> {
  const staleCutoff = new Date(
    Date.now() - STALE_TASK_HOURS * 60 * 60 * 1000,
  );

  const staleRows = await db
    .select({
      id: issues.id,
      title: issues.title,
      assigneeAgentId: issues.assigneeAgentId,
      startedAt: issues.startedAt,
    })
    .from(issues)
    .where(
      and(
        eq(issues.companyId, companyId),
        eq(issues.status, "in_progress"),
        sql`${issues.updatedAt} < ${staleCutoff.toISOString()}`,
      ),
    );

  const staleCount = staleRows.length;

  let status: HealthCheckStatus = "green";
  let message = "No stale tasks detected";

  if (staleCount > 5) {
    status = "red";
    message = `${staleCount} tasks stale (in_progress with no recent updates)`;
  } else if (staleCount > 0) {
    status = "yellow";
    message = `${staleCount} task${staleCount === 1 ? "" : "s"} stale (in_progress with no recent updates)`;
  }

  const details: Record<string, unknown> = {};
  if (staleRows.length > 0) {
    details.staleTasks = staleRows.slice(0, 10).map((t) => ({
      id: t.id,
      title: t.title,
      assigneeAgentId: t.assigneeAgentId,
      startedAt: t.startedAt?.toISOString() ?? null,
    }));
    if (staleRows.length > 10) {
      details.truncated = true;
      details.totalStale = staleRows.length;
    }
  }

  return {
    entry: {
      name: "Stale Tasks",
      status,
      message,
      ...(Object.keys(details).length > 0 ? { details } : {}),
    },
    staleCount,
  };
}

async function checkDatabase(
  db: Db,
): Promise<{ entry: HealthCheckEntry }> {
  try {
    await db.execute(sql`SELECT 1`);
    return {
      entry: {
        name: "Database",
        status: "green",
        message: "Database connection healthy",
      },
    };
  } catch (err) {
    return {
      entry: {
        name: "Database",
        status: "red",
        message: `Database connection failed: ${err instanceof Error ? err.message : String(err)}`,
      },
    };
  }
}

async function checkApiKeys(
  db: Db,
  companyId: string,
): Promise<{ entry: HealthCheckEntry; agentsWithoutKeys: number }> {
  const activeAgents = await db
    .select({
      id: agents.id,
      name: agents.name,
      adapterType: agents.adapterType,
      adapterConfig: agents.adapterConfig,
    })
    .from(agents)
    .where(
      and(
        eq(agents.companyId, companyId),
        ne(agents.status, "terminated"),
        ne(agents.status, "pending_approval"),
      ),
    );

  if (activeAgents.length === 0) {
    return {
      entry: {
        name: "API Keys",
        status: "green",
        message: "No active agents to validate",
      },
      agentsWithoutKeys: 0,
    };
  }

  // Check which agents use API-based adapters that require provider keys.
  // Local adapters (claude_local, codex_local, cursor, etc.) typically
  // rely on locally-configured credentials rather than Paperclip-managed
  // API keys, so we focus on agents whose adapter config references an
  // API key or provider that should be validated.
  const apiBasedAdapters = new Set(["process", "http", "openclaw_gateway"]);
  const apiAgents = activeAgents.filter((a) =>
    apiBasedAdapters.has(a.adapterType),
  );

  const missingKeyAgents = apiAgents.filter((a) => {
    const config = a.adapterConfig as Record<string, unknown> | null;
    if (!config) return true;
    // Check for common API key field patterns
    const hasApiKey =
      typeof config.apiKey === "string" && config.apiKey.length > 0;
    const hasToken =
      typeof config.token === "string" && config.token.length > 0;
    const hasUrl =
      typeof config.url === "string" && config.url.length > 0;
    // For process/http adapters, at least a URL or key should be present
    if (a.adapterType === "http" && !hasUrl) return true;
    if (a.adapterType === "openclaw_gateway" && !hasApiKey && !hasToken)
      return true;
    return false;
  });

  const agentsWithoutKeys = missingKeyAgents.length;

  let status: HealthCheckStatus = "green";
  let message = "All agent provider configurations valid";

  if (agentsWithoutKeys > 0 && agentsWithoutKeys < apiAgents.length) {
    status = "yellow";
    message = `${agentsWithoutKeys} agent${agentsWithoutKeys === 1 ? "" : "s"} may have missing provider configuration`;
  } else if (apiAgents.length > 0 && agentsWithoutKeys === apiAgents.length) {
    status = "red";
    message = `All ${agentsWithoutKeys} API-based agents have missing provider configuration`;
  }

  const details: Record<string, unknown> = {};
  if (missingKeyAgents.length > 0) {
    details.agentsWithIssues = missingKeyAgents.map((a) => ({
      id: a.id,
      name: a.name,
      adapterType: a.adapterType,
    }));
  }

  return {
    entry: {
      name: "API Keys",
      status,
      message,
      ...(Object.keys(details).length > 0 ? { details } : {}),
    },
    agentsWithoutKeys,
  };
}
