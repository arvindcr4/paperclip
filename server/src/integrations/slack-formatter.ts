/**
 * Transforms internal Paperclip domain objects into Slack Block Kit messages.
 * Pure functions only — no side-effects or network calls.
 */

import type { SlackBlock, SlackMessage } from "./slack-client.js";

// ── Helpers ──────────────────────────────────────────────────────────

function header(text: string): SlackBlock {
  return { type: "header", text: { type: "plain_text", text, emoji: true } };
}

function section(markdown: string): SlackBlock {
  return { type: "section", text: { type: "mrkdwn", text: markdown } };
}

function fields(pairs: Array<{ label: string; value: string }>): SlackBlock {
  return {
    type: "section",
    fields: pairs.map(({ label, value }) => ({
      type: "mrkdwn",
      text: `*${label}:*\n${value}`,
    })),
  };
}

function divider(): SlackBlock {
  return { type: "divider" };
}

function context(parts: string[]): SlackBlock {
  return {
    type: "context",
    elements: parts.map((text) => ({ type: "mrkdwn", text })),
  };
}

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function statusEmoji(status: string): string {
  const map: Record<string, string> = {
    succeeded: ":white_check_mark:",
    failed: ":x:",
    cancelled: ":no_entry_sign:",
    timed_out: ":hourglass:",
    running: ":arrows_counterclockwise:",
    active: ":large_green_circle:",
    idle: ":large_blue_circle:",
    paused: ":double_vertical_bar:",
    error: ":red_circle:",
    terminated: ":skull:",
  };
  return map[status] ?? `:question:`;
}

// ── Task Completed ───────────────────────────────────────────────────

export interface TaskCompletedPayload {
  agentName: string;
  agentRole: string;
  taskTitle: string;
  taskIdentifier: string;
  status: string;
  companyName: string;
  durationMs?: number;
}

export function formatTaskCompleted(payload: TaskCompletedPayload): SlackMessage {
  const durationText = payload.durationMs
    ? `${Math.round(payload.durationMs / 1000)}s`
    : "N/A";

  return {
    text: `${statusEmoji(payload.status)} Agent *${payload.agentName}* finished task ${payload.taskIdentifier}: ${payload.taskTitle}`,
    blocks: [
      header(`${statusEmoji(payload.status)} Task ${payload.status === "succeeded" ? "Completed" : payload.status}`),
      fields([
        { label: "Agent", value: `${payload.agentName} (${payload.agentRole})` },
        { label: "Task", value: `${payload.taskIdentifier}: ${payload.taskTitle}` },
        { label: "Status", value: payload.status },
        { label: "Duration", value: durationText },
      ]),
      context([`Company: ${payload.companyName}`]),
    ],
  };
}

// ── Budget Alert ─────────────────────────────────────────────────────

export interface BudgetAlertPayload {
  agentName: string;
  agentId: string;
  spentCents: number;
  budgetCents: number;
  companyName: string;
}

export function formatBudgetAlert(payload: BudgetAlertPayload): SlackMessage {
  const utilization =
    payload.budgetCents > 0
      ? ((payload.spentCents / payload.budgetCents) * 100).toFixed(1)
      : "N/A";

  return {
    text: `:rotating_light: Agent *${payload.agentName}* hit budget limit (${formatCents(payload.spentCents)} / ${formatCents(payload.budgetCents)})`,
    blocks: [
      header(":rotating_light: Budget Limit Reached"),
      section(
        `Agent *${payload.agentName}* has reached its monthly budget limit and has been paused.`,
      ),
      fields([
        { label: "Agent", value: payload.agentName },
        { label: "Spent", value: formatCents(payload.spentCents) },
        { label: "Budget", value: formatCents(payload.budgetCents) },
        { label: "Utilization", value: `${utilization}%` },
      ]),
      context([`Company: ${payload.companyName}`]),
    ],
  };
}

// ── Daily Summary ────────────────────────────────────────────────────

export interface DailySummaryAgent {
  name: string;
  status: string;
  tasksCompleted: number;
  costCents: number;
}

export interface DailySummaryPayload {
  companyName: string;
  date: string;
  totalTasksCompleted: number;
  totalCostCents: number;
  budgetCents: number;
  agents: DailySummaryAgent[];
}

export function formatDailySummary(payload: DailySummaryPayload): SlackMessage {
  const utilization =
    payload.budgetCents > 0
      ? ((payload.totalCostCents / payload.budgetCents) * 100).toFixed(1)
      : "N/A";

  const agentLines = payload.agents.map(
    (a) =>
      `${statusEmoji(a.status)} *${a.name}*: ${a.tasksCompleted} task(s), ${formatCents(a.costCents)}`,
  );

  return {
    text: `:newspaper: Daily Summary for ${payload.companyName} — ${payload.date}`,
    blocks: [
      header(`:newspaper: Daily Summary — ${payload.date}`),
      fields([
        { label: "Tasks Completed", value: String(payload.totalTasksCompleted) },
        { label: "Total Cost", value: formatCents(payload.totalCostCents) },
        { label: "Monthly Budget", value: formatCents(payload.budgetCents) },
        { label: "Budget Utilization", value: `${utilization}%` },
      ]),
      divider(),
      section("*Agent Breakdown:*"),
      ...(agentLines.length > 0
        ? [section(agentLines.join("\n"))]
        : [section("_No agent activity today._")]),
      context([`Company: ${payload.companyName}`]),
    ],
  };
}

// ── Status Response (slash command) ──────────────────────────────────

export interface StatusPayload {
  companyName: string;
  agents: {
    active: number;
    running: number;
    paused: number;
    error: number;
  };
  tasks: {
    open: number;
    inProgress: number;
    blocked: number;
    done: number;
  };
  costs: {
    monthSpendCents: number;
    monthBudgetCents: number;
    monthUtilizationPercent: number;
  };
  pendingApprovals: number;
  staleTasks: number;
}

export function formatStatus(payload: StatusPayload): SlackMessage {
  return {
    text: `Paperclip status for ${payload.companyName}`,
    blocks: [
      header(`:paperclip: Paperclip Status — ${payload.companyName}`),
      fields([
        {
          label: "Agents",
          value: [
            `${statusEmoji("active")} Active: ${payload.agents.active}`,
            `${statusEmoji("running")} Running: ${payload.agents.running}`,
            `${statusEmoji("paused")} Paused: ${payload.agents.paused}`,
            `${statusEmoji("error")} Error: ${payload.agents.error}`,
          ].join("\n"),
        },
        {
          label: "Tasks",
          value: [
            `Open: ${payload.tasks.open}`,
            `In Progress: ${payload.tasks.inProgress}`,
            `Blocked: ${payload.tasks.blocked}`,
            `Done: ${payload.tasks.done}`,
          ].join("\n"),
        },
      ]),
      fields([
        {
          label: "Costs (this month)",
          value: `${formatCents(payload.costs.monthSpendCents)} / ${formatCents(payload.costs.monthBudgetCents)} (${payload.costs.monthUtilizationPercent}%)`,
        },
        {
          label: "Attention Needed",
          value: [
            `Pending approvals: ${payload.pendingApprovals}`,
            `Stale tasks: ${payload.staleTasks}`,
          ].join("\n"),
        },
      ]),
    ],
  };
}
