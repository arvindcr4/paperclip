import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/queryKeys";
import { agentMetricsApi } from "@/api/agentMetrics";
import type { AgentMetricsPeriod, AgentScorecard } from "@paperclipai/shared";

const PERIODS: { label: string; value: AgentMetricsPeriod }[] = [
  { label: "7 days", value: "rolling_7d" },
  { label: "30 days", value: "rolling_30d" },
  { label: "90 days", value: "rolling_90d" },
];

function ScoreBar({ score }: { score: number }) {
  const pct = Math.round(score * 100);
  const color =
    pct >= 80 ? "bg-green-500" : pct >= 60 ? "bg-yellow-500" : "bg-red-500";
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 flex-1 rounded-full bg-muted overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-sm font-semibold tabular-nums w-10 text-right">{pct}%</span>
    </div>
  );
}

function formatMs(ms: number | null): string {
  if (ms === null) return "--";
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  if (ms < 3_600_000) return `${(ms / 60_000).toFixed(1)}m`;
  return `${(ms / 3_600_000).toFixed(1)}h`;
}

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function ScorecardCard({ card }: { card: AgentScorecard }) {
  return (
    <div className="rounded-lg border bg-card p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-sm">{card.agentName}</h3>
          <span className="text-xs text-muted-foreground capitalize">{card.agentStatus}</span>
        </div>
      </div>

      <ScoreBar score={card.overallScore} />

      <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        <div>
          <span className="text-muted-foreground">Completion</span>
          <p className="font-medium">{Math.round(card.completionRate * 100)}% ({card.tasksCompleted}/{card.tasksAssigned})</p>
        </div>
        <div>
          <span className="text-muted-foreground">Avg time</span>
          <p className="font-medium">{formatMs(card.avgCompletionMs)}</p>
        </div>
        <div>
          <span className="text-muted-foreground">Cost/task</span>
          <p className="font-medium">{card.costPerTask !== null ? formatCents(card.costPerTask) : "--"}</p>
        </div>
        <div>
          <span className="text-muted-foreground">Reliability</span>
          <p className="font-medium">{Math.round(card.reliabilityRate * 100)}% ({card.successfulHeartbeats}/{card.totalHeartbeats})</p>
        </div>
        <div>
          <span className="text-muted-foreground">Total cost</span>
          <p className="font-medium">{formatCents(card.totalCostCents)}</p>
        </div>
        <div>
          <span className="text-muted-foreground">Tokens</span>
          <p className="font-medium">{(card.totalInputTokens + card.totalOutputTokens).toLocaleString()}</p>
        </div>
      </div>
    </div>
  );
}

export function AgentScorecards({ companyId }: { companyId: string }) {
  const [period, setPeriod] = useState<AgentMetricsPeriod>("rolling_30d");

  const { data: scorecards, isLoading } = useQuery({
    queryKey: queryKeys.agentMetrics.scorecards(companyId, period),
    queryFn: () => agentMetricsApi.scorecards(companyId, period),
  });

  const sorted = [...(scorecards ?? [])].sort(
    (a, b) => b.overallScore - a.overallScore,
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Agent Performance</h2>
        <div className="flex gap-1">
          {PERIODS.map((p) => (
            <button
              key={p.value}
              onClick={() => setPeriod(p.value)}
              className={`px-3 py-1 text-xs rounded-md transition-colors ${
                period === p.value
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="text-sm text-muted-foreground">Loading scorecards...</div>
      ) : sorted.length === 0 ? (
        <div className="text-sm text-muted-foreground">
          No agent performance data for this period.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sorted.map((card) => (
            <ScorecardCard key={card.agentId} card={card} />
          ))}
        </div>
      )}
    </div>
  );
}
