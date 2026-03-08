import { describe, expect, it } from "vitest";
import {
  formatTaskCompleted,
  formatBudgetAlert,
  formatDailySummary,
  formatStatus,
} from "../integrations/slack-formatter.js";

describe("formatTaskCompleted", () => {
  it("formats a succeeded task with duration", () => {
    const message = formatTaskCompleted({
      agentName: "CodeBot",
      agentRole: "engineer",
      taskTitle: "Fix login bug",
      taskIdentifier: "PAP-42",
      status: "succeeded",
      companyName: "Acme Corp",
      durationMs: 65_000,
    });

    expect(message.text).toContain("CodeBot");
    expect(message.text).toContain("PAP-42");
    expect(message.text).toContain("Fix login bug");
    expect(message.blocks).toBeDefined();
    expect(message.blocks!.length).toBeGreaterThan(0);

    const allText = JSON.stringify(message.blocks);
    expect(allText).toContain("CodeBot");
    expect(allText).toContain("engineer");
    expect(allText).toContain("65s");
    expect(allText).toContain("Completed");
  });

  it("formats a failed task without duration", () => {
    const message = formatTaskCompleted({
      agentName: "CodeBot",
      agentRole: "engineer",
      taskTitle: "Deploy service",
      taskIdentifier: "PAP-99",
      status: "failed",
      companyName: "Acme Corp",
    });

    const allText = JSON.stringify(message.blocks);
    expect(allText).toContain("failed");
    expect(allText).toContain("N/A");
  });
});

describe("formatBudgetAlert", () => {
  it("includes spend and budget amounts", () => {
    const message = formatBudgetAlert({
      agentName: "SpendyBot",
      agentId: "agent-123",
      spentCents: 5000,
      budgetCents: 5000,
      companyName: "Acme Corp",
    });

    expect(message.text).toContain("SpendyBot");
    expect(message.text).toContain("$50.00");
    expect(message.blocks).toBeDefined();

    const allText = JSON.stringify(message.blocks);
    expect(allText).toContain("100.0%");
    expect(allText).toContain("Budget Limit Reached");
  });

  it("handles zero budget gracefully", () => {
    const message = formatBudgetAlert({
      agentName: "FreeBot",
      agentId: "agent-456",
      spentCents: 100,
      budgetCents: 0,
      companyName: "Acme Corp",
    });

    const allText = JSON.stringify(message.blocks);
    expect(allText).toContain("N/A");
  });
});

describe("formatDailySummary", () => {
  it("includes agent breakdown and totals", () => {
    const message = formatDailySummary({
      companyName: "Acme Corp",
      date: "2025-01-15",
      totalTasksCompleted: 12,
      totalCostCents: 3450,
      budgetCents: 10000,
      agents: [
        { name: "CodeBot", status: "active", tasksCompleted: 8, costCents: 2000 },
        { name: "TestBot", status: "idle", tasksCompleted: 4, costCents: 1450 },
      ],
    });

    expect(message.text).toContain("Daily Summary");
    expect(message.text).toContain("Acme Corp");

    const allText = JSON.stringify(message.blocks);
    expect(allText).toContain("12");
    expect(allText).toContain("$34.50");
    expect(allText).toContain("CodeBot");
    expect(allText).toContain("TestBot");
    expect(allText).toContain("34.5%");
  });

  it("shows placeholder when no agents had activity", () => {
    const message = formatDailySummary({
      companyName: "Acme Corp",
      date: "2025-01-15",
      totalTasksCompleted: 0,
      totalCostCents: 0,
      budgetCents: 10000,
      agents: [],
    });

    const allText = JSON.stringify(message.blocks);
    expect(allText).toContain("No agent activity today");
  });
});

describe("formatStatus", () => {
  it("renders complete status payload", () => {
    const message = formatStatus({
      companyName: "Acme Corp",
      agents: { active: 3, running: 1, paused: 0, error: 0 },
      tasks: { open: 5, inProgress: 2, blocked: 1, done: 20 },
      costs: {
        monthSpendCents: 4200,
        monthBudgetCents: 10000,
        monthUtilizationPercent: 42,
      },
      pendingApprovals: 2,
      staleTasks: 1,
    });

    expect(message.text).toContain("Acme Corp");
    expect(message.blocks).toBeDefined();

    const allText = JSON.stringify(message.blocks);
    expect(allText).toContain("Active: 3");
    expect(allText).toContain("Running: 1");
    expect(allText).toContain("In Progress: 2");
    expect(allText).toContain("$42.00");
    expect(allText).toContain("42%");
    expect(allText).toContain("Pending approvals: 2");
    expect(allText).toContain("Stale tasks: 1");
  });
});
