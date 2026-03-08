import { Command } from "commander";
import pc from "picocolors";
import type { CompanyHealthReport, HealthCheckStatus } from "@paperclipai/shared";
import {
  addCommonClientOptions,
  handleCommandError,
  printOutput,
  resolveCommandContext,
  type BaseClientOptions,
} from "./common.js";

interface HealthCheckOptions extends BaseClientOptions {
  companyId?: string;
}

const STATUS_INDICATOR: Record<HealthCheckStatus, string> = {
  green: pc.green("[GREEN]"),
  yellow: pc.yellow("[YELLOW]"),
  red: pc.red("[RED]"),
};

const STATUS_ICON: Record<HealthCheckStatus, string> = {
  green: pc.green("  OK"),
  yellow: pc.yellow("WARN"),
  red: pc.red("FAIL"),
};

function formatReport(report: CompanyHealthReport): void {
  console.log("");
  console.log(
    pc.bold(`Company Health Report ${STATUS_INDICATOR[report.overallStatus]}`),
  );
  console.log(pc.dim(`Checked at: ${report.checkedAt}`));
  console.log(pc.dim(`Company:    ${report.companyId}`));
  console.log("");

  const checks = [
    report.checks.database,
    report.checks.agentHeartbeats,
    report.checks.budget,
    report.checks.staleTasks,
    report.checks.apiKeys,
  ];

  for (const check of checks) {
    const icon = STATUS_ICON[check.status];
    console.log(`  ${icon}  ${pc.bold(check.name)}: ${check.message}`);
  }

  console.log("");
  console.log(pc.bold("Summary"));
  console.log(
    `  Agents: ${report.summary.respondingAgents}/${report.summary.totalAgents} responding`,
  );
  if (report.summary.unresponsiveAgents > 0) {
    console.log(
      pc.yellow(
        `  Unresponsive: ${report.summary.unresponsiveAgents} agent${report.summary.unresponsiveAgents === 1 ? "" : "s"}`,
      ),
    );
  }
  console.log(`  Budget used: ${report.summary.budgetUsedPercent}%`);
  if (report.summary.staleTaskCount > 0) {
    console.log(
      pc.yellow(
        `  Stale tasks: ${report.summary.staleTaskCount}`,
      ),
    );
  }
  if (report.summary.agentsWithInvalidKeys > 0) {
    console.log(
      pc.yellow(
        `  Agents with config issues: ${report.summary.agentsWithInvalidKeys}`,
      ),
    );
  }
  console.log("");

  if (report.overallStatus === "green") {
    console.log(pc.green("All checks passed."));
  } else if (report.overallStatus === "yellow") {
    console.log(pc.yellow("Some checks have warnings. Review above for details."));
  } else {
    console.log(pc.red("Critical issues detected. Immediate attention required."));
  }
  console.log("");
}

export function registerHealthCheckCommands(program: Command): void {
  addCommonClientOptions(
    program
      .command("health-check")
      .description("Run a comprehensive health check on a company")
      .requiredOption("-C, --company-id <id>", "Company ID")
      .action(async (opts: HealthCheckOptions) => {
        try {
          const ctx = resolveCommandContext(opts, { requireCompany: true });
          const report = await ctx.api.get<CompanyHealthReport>(
            `/api/companies/${ctx.companyId}/health`,
          );

          if (!report) {
            console.error(pc.red("Health check returned no data."));
            process.exit(1);
          }

          if (ctx.json) {
            printOutput(report, { json: true });
          } else {
            formatReport(report);
          }

          if (report.overallStatus === "red") {
            process.exit(2);
          }
        } catch (err) {
          handleCommandError(err);
        }
      }),
    { includeCompany: false },
  );
}
