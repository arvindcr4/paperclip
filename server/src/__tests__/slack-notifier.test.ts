import { afterEach, describe, expect, it, vi } from "vitest";
import type { SlackConfig } from "../integrations/slack-config.js";

// Mock the dependencies before importing the module under test
vi.mock("../integrations/slack-client.js", () => ({
  postToWebhook: vi.fn().mockResolvedValue({ ok: true }),
  verifySlackSignature: vi.fn().mockReturnValue(true),
}));

vi.mock("../services/live-events.js", () => ({
  subscribeCompanyLiveEvents: vi.fn((_companyId: string, listener: (event: unknown) => void) => {
    (globalThis as any).__slackTestListener = listener;
    return () => {};
  }),
}));

vi.mock("../middleware/logger.js", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock("../services/dashboard.js", () => ({
  dashboardService: vi.fn(() => ({
    summary: vi.fn().mockResolvedValue({
      agents: { active: 2, running: 1, paused: 0, error: 0 },
      tasks: { open: 5, inProgress: 2, blocked: 0, done: 10 },
      costs: { monthSpendCents: 1500, monthBudgetCents: 10000, monthUtilizationPercent: 15 },
      pendingApprovals: 1,
      staleTasks: 0,
    }),
  })),
}));

const { subscribeCompanyLiveEvents } = await import("../services/live-events.js");
const { subscribeCompany, buildStatusPayload, stopDailySummaryScheduler } = await import(
  "../integrations/slack-notifier.js"
);

function makeConfig(overrides?: Partial<SlackConfig>): SlackConfig {
  return {
    webhookUrl: "https://hooks.slack.com/test",
    signingSecret: "test-secret",
    enabled: true,
    dailySummaryHourUtc: 9,
    ...overrides,
  };
}

/**
 * Creates a mock Db that returns the given rows for successive select()
 * chains. Each call to select() pops the next result from the list.
 */
function makeMockDb(selectResults: unknown[][] = []) {
  let callIndex = 0;
  return {
    select: vi.fn(() => {
      const rows = selectResults[callIndex] ?? [];
      callIndex++;
      return {
        from: vi.fn(() => ({
          where: vi.fn(() => Promise.resolve(rows)),
          limit: vi.fn(() => Promise.resolve(rows.slice(0, 1))),
        })),
      };
    }),
  } as any;
}

afterEach(() => {
  vi.clearAllMocks();
  stopDailySummaryScheduler();
});

describe("subscribeCompany", () => {
  it("registers a live-event listener for the company", () => {
    const config = makeConfig();
    const db = makeMockDb();

    subscribeCompany(config, db, "c1");

    expect(subscribeCompanyLiveEvents).toHaveBeenCalledWith("c1", expect.any(Function));
  });

  it("does nothing when integration is disabled", () => {
    const config = makeConfig({ enabled: false });
    const db = makeMockDb();

    subscribeCompany(config, db, "c1");

    expect(subscribeCompanyLiveEvents).not.toHaveBeenCalled();
  });
});

describe("buildStatusPayload", () => {
  it("returns a status payload for a valid company", async () => {
    // buildStatusPayload calls db.select().from(companies).where(...) first
    const companyRows = [{ id: "c1", name: "Acme Corp", budgetMonthlyCents: 10000 }];
    const db = makeMockDb([companyRows]);

    const result = await buildStatusPayload(db, "c1");

    expect(result).not.toBeNull();
    expect(result!.companyName).toBe("Acme Corp");
    expect(result!.agents.active).toBe(2);
    expect(result!.pendingApprovals).toBe(1);
  });

  it("returns null when company is not found", async () => {
    const db = makeMockDb([[]]);
    const result = await buildStatusPayload(db, "nonexistent");

    expect(result).toBeNull();
  });
});
