import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { costsApi } from "../api/costs";
import type { CostByProject } from "../api/costs";
import { queryKeys } from "../lib/queryKeys";
import { formatCents } from "../lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { ChartCard } from "./ActivityCharts";
import type {
  CostByAgent,
  CostDaily,
  CostAgentBudget,
  CostSummary,
} from "@paperclipai/shared";

/* ------------------------------------------------------------------ */
/*  Color palette for agent series                                     */
/* ------------------------------------------------------------------ */

const AGENT_COLORS = [
  "#3b82f6", // blue
  "#10b981", // emerald
  "#f59e0b", // amber
  "#ef4444", // red
  "#8b5cf6", // violet
  "#ec4899", // pink
  "#06b6d4", // cyan
  "#f97316", // orange
  "#14b8a6", // teal
  "#6366f1", // indigo
];

function agentColor(index: number): string {
  return AGENT_COLORS[index % AGENT_COLORS.length];
}

/* ------------------------------------------------------------------ */
/*  Helper: format a date label from YYYY-MM-DD                        */
/* ------------------------------------------------------------------ */

function shortDateLabel(dateStr: string): string {
  const d = new Date(dateStr + "T12:00:00");
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

/* ------------------------------------------------------------------ */
/*  1. Agent Spend Bar Chart                                           */
/* ------------------------------------------------------------------ */

function AgentSpendBarChart({ data }: { data: CostByAgent[] }) {
  const maxCost = Math.max(...data.map((r) => r.costCents), 1);

  if (data.length === 0) {
    return <p className="text-xs text-muted-foreground">No agent cost data yet.</p>;
  }

  return (
    <div className="space-y-2">
      {data.map((row, i) => {
        const widthPct = (row.costCents / maxCost) * 100;
        return (
          <div key={row.agentId} className="flex items-center gap-3 text-sm">
            <span className="w-28 truncate text-xs text-muted-foreground shrink-0">
              {row.agentName ?? row.agentId.slice(0, 8)}
            </span>
            <div className="flex-1 h-5 bg-muted/30 rounded overflow-hidden relative">
              <div
                className="h-full rounded transition-[width] duration-300"
                style={{
                  width: `${Math.max(widthPct, 1)}%`,
                  backgroundColor: agentColor(i),
                }}
              />
            </div>
            <span className="text-xs font-medium shrink-0 w-16 text-right tabular-nums">
              {formatCents(row.costCents)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  2. Daily Spending Trend (Line Chart via SVG polyline)              */
/* ------------------------------------------------------------------ */

function DailySpendLineChart({ data }: { data: CostDaily[] }) {
  if (data.length === 0) {
    return <p className="text-xs text-muted-foreground">No daily spending data yet.</p>;
  }

  const maxCost = Math.max(...data.map((r) => r.costCents), 1);
  const chartW = 100;
  const chartH = 80;
  const padX = 0;
  const padY = 4;

  const points = data.map((row, i) => {
    const x = padX + (i / Math.max(data.length - 1, 1)) * (chartW - 2 * padX);
    const y = chartH - padY - ((row.costCents / maxCost) * (chartH - 2 * padY));
    return { x, y, row };
  });

  const polyline = points.map((p) => `${p.x},${p.y}`).join(" ");

  const areaPath = [
    `M ${points[0].x},${chartH - padY}`,
    ...points.map((p) => `L ${p.x},${p.y}`),
    `L ${points[points.length - 1].x},${chartH - padY}`,
    "Z",
  ].join(" ");

  const showLabels = data.length <= 30;

  return (
    <div>
      <svg
        viewBox={`0 0 ${chartW} ${chartH}`}
        className="w-full h-24"
        preserveAspectRatio="none"
      >
        <path d={areaPath} fill="#3b82f6" fillOpacity="0.1" />
        <polyline
          points={polyline}
          fill="none"
          stroke="#3b82f6"
          strokeWidth="1.2"
          vectorEffect="non-scaling-stroke"
        />
        {points.map((p, i) => (
          <circle
            key={i}
            cx={p.x}
            cy={p.y}
            r="1.5"
            fill="#3b82f6"
            vectorEffect="non-scaling-stroke"
          >
            <title>{`${p.row.date}: ${formatCents(p.row.costCents)}`}</title>
          </circle>
        ))}
      </svg>
      {showLabels && (
        <div className="flex mt-1.5">
          {data.map((row, i) => (
            <div key={row.date} className="flex-1 text-center">
              {(i === 0 || i === data.length - 1 || (data.length > 7 && i === Math.floor(data.length / 2))) ? (
                <span className="text-[9px] text-muted-foreground tabular-nums">
                  {shortDateLabel(row.date)}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  3. Budget Utilization per Agent                                    */
/* ------------------------------------------------------------------ */

function BudgetUtilizationTable({ data }: { data: CostAgentBudget[] }) {
  const withBudget = data.filter((r) => r.budgetCents > 0);
  const noBudget = data.filter((r) => r.budgetCents === 0);

  if (data.length === 0) {
    return <p className="text-xs text-muted-foreground">No agents configured.</p>;
  }

  return (
    <div className="space-y-2">
      {withBudget.map((row) => (
        <div key={row.agentId} className="space-y-1">
          <div className="flex items-center justify-between text-sm">
            <span className="truncate text-xs">
              {row.agentName ?? row.agentId.slice(0, 8)}
            </span>
            <span className="text-xs tabular-nums shrink-0 ml-2">
              <span className="font-medium">{row.utilizationPercent}%</span>
              <span className="text-muted-foreground ml-1">
                ({formatCents(row.spentCents)} / {formatCents(row.budgetCents)})
              </span>
            </span>
          </div>
          <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-[width,background-color] duration-150 ${
                row.utilizationPercent > 90
                  ? "bg-red-400"
                  : row.utilizationPercent > 70
                    ? "bg-yellow-400"
                    : "bg-green-400"
              }`}
              style={{ width: `${Math.min(100, row.utilizationPercent)}%` }}
            />
          </div>
        </div>
      ))}
      {noBudget.length > 0 && (
        <div className="pt-1 border-t border-border">
          <p className="text-[10px] text-muted-foreground/60 mb-1">No budget set</p>
          {noBudget.map((row) => (
            <div key={row.agentId} className="flex items-center justify-between text-xs py-0.5">
              <span className="truncate">
                {row.agentName ?? row.agentId.slice(0, 8)}
              </span>
              <span className="text-muted-foreground tabular-nums shrink-0 ml-2">
                {formatCents(row.spentCents)} spent
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  4. Cost Breakdown by Project                                       */
/* ------------------------------------------------------------------ */

function ProjectCostBreakdown({ data }: { data: CostByProject[] }) {
  const total = data.reduce((acc, r) => acc + r.costCents, 0);

  if (data.length === 0) {
    return <p className="text-xs text-muted-foreground">No project cost data yet.</p>;
  }

  return (
    <div className="space-y-2">
      {data.map((row, i) => {
        const pct = total > 0 ? ((row.costCents / total) * 100).toFixed(1) : "0.0";
        return (
          <div key={row.projectId ?? "unattributed"} className="flex items-center gap-3 text-sm">
            <span
              className="h-2.5 w-2.5 rounded-full shrink-0"
              style={{ backgroundColor: agentColor(i) }}
            />
            <span className="flex-1 truncate text-xs">
              {row.projectName ?? row.projectId ?? "Unattributed"}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums shrink-0">
              {pct}%
            </span>
            <span className="text-xs font-medium tabular-nums shrink-0 w-16 text-right">
              {formatCents(row.costCents)}
            </span>
          </div>
        );
      })}
      {total > 0 && (
        <div className="flex items-center justify-between pt-1 border-t border-border text-xs">
          <span className="font-medium">Total</span>
          <span className="font-medium tabular-nums">{formatCents(total)}</span>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  5. Projected Monthly Spend                                         */
/* ------------------------------------------------------------------ */

function ProjectedMonthlySpend({ summary }: { summary: CostSummary }) {
  const projection = useMemo(() => {
    const now = new Date();
    const dayOfMonth = now.getDate();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();

    if (dayOfMonth === 0 || summary.spendCents === 0) {
      return {
        projectedCents: 0,
        dailyAvgCents: 0,
        daysRemaining: daysInMonth - dayOfMonth,
        daysElapsed: dayOfMonth,
        daysInMonth,
        overBudget: false,
        projectedUtilization: 0,
      };
    }

    const dailyAvgCents = summary.spendCents / dayOfMonth;
    const projectedCents = Math.round(dailyAvgCents * daysInMonth);
    const projectedUtilization =
      summary.budgetCents > 0
        ? Number(((projectedCents / summary.budgetCents) * 100).toFixed(1))
        : 0;

    return {
      projectedCents,
      dailyAvgCents: Math.round(dailyAvgCents),
      daysRemaining: daysInMonth - dayOfMonth,
      daysElapsed: dayOfMonth,
      daysInMonth,
      overBudget: summary.budgetCents > 0 && projectedCents > summary.budgetCents,
      projectedUtilization,
    };
  }, [summary]);

  return (
    <div className="space-y-3">
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-bold tabular-nums">
          {formatCents(projection.projectedCents)}
        </span>
        <span className="text-sm text-muted-foreground">projected</span>
      </div>

      {summary.budgetCents > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">vs. budget</span>
            <span
              className={`font-medium ${
                projection.overBudget ? "text-red-500" : "text-green-600"
              }`}
            >
              {projection.projectedUtilization}%
            </span>
          </div>
          <div className="w-full h-2 bg-muted rounded-full overflow-hidden relative">
            <div
              className="h-full rounded-full bg-blue-500 absolute inset-y-0 left-0"
              style={{ width: `${Math.min(100, summary.utilizationPercent)}%` }}
            />
            <div
              className={`h-full w-0.5 absolute inset-y-0 ${
                projection.overBudget ? "bg-red-500" : "bg-green-500"
              }`}
              style={{ left: `${Math.min(100, projection.projectedUtilization)}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px] text-muted-foreground/60">
            <span>Current: {formatCents(summary.spendCents)}</span>
            <span>Budget: {formatCents(summary.budgetCents)}</span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-md border border-border p-2">
          <p className="text-muted-foreground">Daily avg</p>
          <p className="font-medium tabular-nums">{formatCents(projection.dailyAvgCents)}</p>
        </div>
        <div className="rounded-md border border-border p-2">
          <p className="text-muted-foreground">Days remaining</p>
          <p className="font-medium tabular-nums">{projection.daysRemaining}</p>
        </div>
      </div>

      {projection.overBudget && (
        <p className="text-xs text-red-500 font-medium">
          At current rate, projected spend will exceed budget by{" "}
          {formatCents(projection.projectedCents - summary.budgetCents)}.
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Main Dashboard Component                                           */
/* ------------------------------------------------------------------ */

interface CostAnalyticsDashboardProps {
  companyId: string;
  from?: string;
  to?: string;
}

export function CostAnalyticsDashboard({
  companyId,
  from,
  to,
}: CostAnalyticsDashboardProps) {
  const { data, isLoading } = useQuery({
    queryKey: [
      ...queryKeys.costs(companyId, from, to),
      ...queryKeys.costsDaily(companyId, from, to),
      ...queryKeys.costsAgentBudgets(companyId),
      "analytics",
    ],
    queryFn: async () => {
      const [summary, byAgent, byProject, daily, agentBudgets] =
        await Promise.all([
          costsApi.summary(companyId, from, to),
          costsApi.byAgent(companyId, from, to),
          costsApi.byProject(companyId, from, to),
          costsApi.daily(companyId, from, to),
          costsApi.agentBudgets(companyId),
        ]);
      return { summary, byAgent, byProject, daily, agentBudgets };
    },
    enabled: !!companyId,
  });

  if (isLoading || !data) {
    return (
      <div className="space-y-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="h-44 w-full animate-pulse rounded-lg border border-border bg-muted/30"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top row: Projected spend + Daily trend */}
      <div className="grid md:grid-cols-2 gap-4">
        <ChartCard title="Projected Monthly Spend" subtitle="Based on current rate">
          <ProjectedMonthlySpend summary={data.summary} />
        </ChartCard>

        <ChartCard title="Daily Spending Trend" subtitle={`${data.daily.length} days`}>
          <DailySpendLineChart data={data.daily} />
        </ChartCard>
      </div>

      {/* Middle row: Agent spend bar chart */}
      <ChartCard title="Total Spend per Agent">
        <AgentSpendBarChart data={data.byAgent} />
      </ChartCard>

      {/* Bottom row: Budget utilization + Project breakdown */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <CardContent className="p-4">
            <h3 className="text-sm font-semibold mb-3">Budget Utilization by Agent</h3>
            <BudgetUtilizationTable data={data.agentBudgets} />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <h3 className="text-sm font-semibold mb-3">Cost Breakdown by Project</h3>
            <ProjectCostBreakdown data={data.byProject} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
