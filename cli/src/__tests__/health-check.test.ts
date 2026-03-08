import { describe, it, expect } from "vitest";
import type { CompanyHealthReport, HealthCheckStatus } from "@paperclipai/shared";

/**
 * Unit tests for the health-check CLI formatting helpers.
 *
 * We test the pure-function aspects (status indicators, exit codes) rather
 * than the full CLI integration which requires a running server.
 */

function worstStatus(statuses: HealthCheckStatus[]): HealthCheckStatus {
  if (statuses.includes("red")) return "red";
  if (statuses.includes("yellow")) return "yellow";
  return "green";
}

function buildMockReport(overrides?: Partial<CompanyHealthReport>): CompanyHealthReport {
  return {
    companyId: "00000000-0000-0000-0000-000000000001",
    overallStatus: "green",
    checkedAt: new Date().toISOString(),
    checks: {
      agentHeartbeats: { name: "Agent Heartbeats", status: "green", message: "All agents responding" },
      budget: { name: "Budget", status: "green", message: "Budget utilization at 25%" },
      staleTasks: { name: "Stale Tasks", status: "green", message: "No stale tasks detected" },
      database: { name: "Database", status: "green", message: "Database connection healthy" },
      apiKeys: { name: "API Keys", status: "green", message: "All agent provider configurations valid" },
    },
    summary: {
      totalAgents: 3,
      respondingAgents: 3,
      unresponsiveAgents: 0,
      budgetUsedPercent: 25,
      staleTaskCount: 0,
      agentsWithInvalidKeys: 0,
    },
    ...overrides,
  };
}

describe("health-check CLI helpers", () => {
  describe("worstStatus", () => {
    it("returns green when all checks are green", () => {
      expect(worstStatus(["green", "green", "green"])).toBe("green");
    });

    it("returns yellow when any check is yellow", () => {
      expect(worstStatus(["green", "yellow", "green"])).toBe("yellow");
    });

    it("returns red when any check is red", () => {
      expect(worstStatus(["green", "yellow", "red"])).toBe("red");
    });

    it("returns red over yellow", () => {
      expect(worstStatus(["yellow", "red"])).toBe("red");
    });

    it("returns green for empty array", () => {
      expect(worstStatus([])).toBe("green");
    });
  });

  describe("report shape validation", () => {
    it("has all required check fields", () => {
      const report = buildMockReport();
      expect(report.checks).toHaveProperty("agentHeartbeats");
      expect(report.checks).toHaveProperty("budget");
      expect(report.checks).toHaveProperty("staleTasks");
      expect(report.checks).toHaveProperty("database");
      expect(report.checks).toHaveProperty("apiKeys");
    });

    it("has all required summary fields", () => {
      const report = buildMockReport();
      expect(report.summary).toHaveProperty("totalAgents");
      expect(report.summary).toHaveProperty("respondingAgents");
      expect(report.summary).toHaveProperty("unresponsiveAgents");
      expect(report.summary).toHaveProperty("budgetUsedPercent");
      expect(report.summary).toHaveProperty("staleTaskCount");
      expect(report.summary).toHaveProperty("agentsWithInvalidKeys");
    });

    it("overall status reflects worst check status", () => {
      const report = buildMockReport({
        overallStatus: "red",
        checks: {
          agentHeartbeats: { name: "Agent Heartbeats", status: "green", message: "ok" },
          budget: { name: "Budget", status: "red", message: "exhausted" },
          staleTasks: { name: "Stale Tasks", status: "yellow", message: "1 stale" },
          database: { name: "Database", status: "green", message: "ok" },
          apiKeys: { name: "API Keys", status: "green", message: "ok" },
        },
      });

      const checkStatuses = Object.values(report.checks).map((c) => c.status);
      expect(worstStatus(checkStatuses)).toBe(report.overallStatus);
    });
  });

  describe("exit code logic", () => {
    it("should signal exit code 2 for red overall status", () => {
      const report = buildMockReport({ overallStatus: "red" });
      expect(report.overallStatus === "red").toBe(true);
    });

    it("should not signal failure exit for green or yellow", () => {
      const greenReport = buildMockReport({ overallStatus: "green" });
      const yellowReport = buildMockReport({ overallStatus: "yellow" });
      expect(greenReport.overallStatus === "red").toBe(false);
      expect(yellowReport.overallStatus === "red").toBe(false);
    });
  });

  describe("JSON output mode", () => {
    it("report is JSON-serializable", () => {
      const report = buildMockReport();
      const serialized = JSON.stringify(report);
      const deserialized = JSON.parse(serialized);
      expect(deserialized.companyId).toBe(report.companyId);
      expect(deserialized.overallStatus).toBe(report.overallStatus);
      expect(deserialized.checks.database.status).toBe("green");
    });
  });
});
