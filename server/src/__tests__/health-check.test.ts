import { describe, it, expect } from "vitest";
import express from "express";
import request from "supertest";
import { healthCheckRoutes } from "../routes/health-check.js";

/**
 * Unit tests for the health-check route handler shape.
 *
 * These tests use a lightweight mock Db that returns canned data so we can
 * validate the response structure and status-derivation logic without a
 * real database.
 */

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface MockRow {
  [key: string]: unknown;
}

function makeMockDb(overrides?: {
  company?: MockRow | null;
  agents?: MockRow[];
  costTotal?: number;
  staleIssues?: MockRow[];
  dbHealthy?: boolean;
}) {
  const company = overrides?.company ?? {
    id: "00000000-0000-0000-0000-000000000001",
    budgetMonthlyCents: 10000,
    spentMonthlyCents: 2000,
  };
  const agentRows = overrides?.agents ?? [];
  const costTotal = overrides?.costTotal ?? 2000;
  const staleIssues = overrides?.staleIssues ?? [];
  const dbHealthy = overrides?.dbHealthy ?? true;

  function chainable(finalRows: MockRow[]) {
    const chain: Record<string, unknown> = {};
    const methods = [
      "select",
      "from",
      "where",
      "groupBy",
      "orderBy",
      "leftJoin",
      "innerJoin",
    ];
    for (const m of methods) {
      chain[m] = () => chain;
    }
    chain.then = (resolve: (rows: MockRow[]) => unknown) =>
      Promise.resolve(resolve(finalRows));
    return chain;
  }

  let selectCallCount = 0;

  const db = {
    execute: async () => {
      if (!dbHealthy) throw new Error("connection refused");
      return [{ "?column?": 1 }];
    },
    select: (..._args: unknown[]) => {
      selectCallCount++;
      const idx = selectCallCount;

      if (idx === 1) {
        // Company lookup
        return chainable(company ? [company] : []);
      }
      if (idx === 2) {
        // checkAgentHeartbeats - active agents
        return chainable(agentRows);
      }
      if (idx === 3) {
        // checkBudget - cost sum
        return chainable([{ total: costTotal }]);
      }
      if (idx === 4) {
        // checkStaleTasks - stale issues
        return chainable(staleIssues);
      }
      if (idx === 5) {
        // checkApiKeys - active agents (requery)
        return chainable(agentRows);
      }
      return chainable([]);
    },
  };

  return db;
}

function buildApp(db: unknown) {
  const app = express();
  app.use((req, _res, next) => {
    (req as unknown as Record<string, unknown>).actor = {
      type: "board",
      userId: "test-user",
      source: "local_implicit",
      companyId: null,
    };
    next();
  });
  app.use(healthCheckRoutes(db as Parameters<typeof healthCheckRoutes>[0]));
  return app;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("GET /companies/:companyId/health", () => {
  it("returns a green report when everything is healthy", async () => {
    const agents = [
      {
        id: "a1",
        name: "Agent 1",
        status: "idle",
        lastHeartbeatAt: new Date(),
        adapterType: "claude_local",
        adapterConfig: {},
      },
    ];
    const db = makeMockDb({ agents, costTotal: 500 });
    const app = buildApp(db);

    const res = await request(app).get(
      "/companies/00000000-0000-0000-0000-000000000001/health",
    );

    expect(res.status).toBe(200);
    expect(res.body.overallStatus).toBe("green");
    expect(res.body.checks.database.status).toBe("green");
    expect(res.body.checks.agentHeartbeats.status).toBe("green");
    expect(res.body.checks.budget.status).toBe("green");
    expect(res.body.checks.staleTasks.status).toBe("green");
    expect(res.body.checks.apiKeys.status).toBe("green");
    expect(res.body.summary.totalAgents).toBe(1);
    expect(res.body.summary.respondingAgents).toBe(1);
  });

  it("returns yellow when some agents are unresponsive", async () => {
    const agents = [
      {
        id: "a1",
        name: "Agent 1",
        status: "idle",
        lastHeartbeatAt: new Date(),
        adapterType: "claude_local",
        adapterConfig: {},
      },
      {
        id: "a2",
        name: "Agent 2",
        status: "idle",
        lastHeartbeatAt: new Date(Date.now() - 30 * 60 * 1000),
        adapterType: "claude_local",
        adapterConfig: {},
      },
    ];
    const db = makeMockDb({ agents, costTotal: 500 });
    const app = buildApp(db);

    const res = await request(app).get(
      "/companies/00000000-0000-0000-0000-000000000001/health",
    );

    expect(res.status).toBe(200);
    expect(res.body.checks.agentHeartbeats.status).toBe("yellow");
    expect(res.body.summary.unresponsiveAgents).toBe(1);
  });

  it("returns red when budget is exhausted", async () => {
    const db = makeMockDb({ costTotal: 15000 });
    const app = buildApp(db);

    const res = await request(app).get(
      "/companies/00000000-0000-0000-0000-000000000001/health",
    );

    expect(res.status).toBe(200);
    expect(res.body.checks.budget.status).toBe("red");
    expect(res.body.overallStatus).toBe("red");
  });

  it("returns yellow when there are stale tasks", async () => {
    const staleIssues = [
      {
        id: "i1",
        title: "Stale task 1",
        assigneeAgentId: "a1",
        startedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      },
    ];
    const db = makeMockDb({ staleIssues, costTotal: 500 });
    const app = buildApp(db);

    const res = await request(app).get(
      "/companies/00000000-0000-0000-0000-000000000001/health",
    );

    expect(res.status).toBe(200);
    expect(res.body.checks.staleTasks.status).toBe("yellow");
    expect(res.body.summary.staleTaskCount).toBe(1);
  });

  it("returns red when database is unreachable", async () => {
    const db = makeMockDb({ dbHealthy: false });
    const app = buildApp(db);

    const res = await request(app).get(
      "/companies/00000000-0000-0000-0000-000000000001/health",
    );

    expect(res.status).toBe(200);
    expect(res.body.checks.database.status).toBe("red");
  });

  it("returns 404 when company does not exist", async () => {
    const db = makeMockDb({ company: null });
    const app = buildApp(db);

    app.use(
      (
        err: { statusCode?: number; message?: string },
        _req: express.Request,
        res: express.Response,
        _next: express.NextFunction,
      ) => {
        res
          .status(err.statusCode ?? 500)
          .json({ error: err.message ?? "Internal error" });
      },
    );

    const res = await request(app).get(
      "/companies/00000000-0000-0000-0000-000000000099/health",
    );

    expect(res.status).toBe(404);
  });

  it("includes correct summary fields in response", async () => {
    const agents = [
      {
        id: "a1",
        name: "Agent 1",
        status: "idle",
        lastHeartbeatAt: new Date(),
        adapterType: "http",
        adapterConfig: { url: "http://example.com" },
      },
    ];
    const db = makeMockDb({ agents, costTotal: 8500 });
    const app = buildApp(db);

    const res = await request(app).get(
      "/companies/00000000-0000-0000-0000-000000000001/health",
    );

    expect(res.status).toBe(200);
    const { summary } = res.body;
    expect(summary).toHaveProperty("totalAgents");
    expect(summary).toHaveProperty("respondingAgents");
    expect(summary).toHaveProperty("unresponsiveAgents");
    expect(summary).toHaveProperty("budgetUsedPercent");
    expect(summary).toHaveProperty("staleTaskCount");
    expect(summary).toHaveProperty("agentsWithInvalidKeys");
  });
});
