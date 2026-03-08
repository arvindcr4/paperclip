export interface AgentPerformanceSnapshot {
  id: string;
  companyId: string;
  agentId: string;
  period: AgentMetricsPeriod;
  tasksAssigned: number;
  tasksCompleted: number;
  tasksCancelled: number;
  completionRate: number;
  avgCompletionMs: number | null;
  medianCompletionMs: number | null;
  totalCostCents: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  costPerTask: number | null;
  totalHeartbeats: number;
  successfulHeartbeats: number;
  failedHeartbeats: number;
  reliabilityRate: number;
  overallScore: number;
  createdAt: string;
}

export interface AgentScorecard {
  agentId: string;
  agentName: string;
  agentStatus: string;
  period: AgentMetricsPeriod;
  tasksAssigned: number;
  tasksCompleted: number;
  tasksCancelled: number;
  completionRate: number;
  avgCompletionMs: number | null;
  totalCostCents: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  costPerTask: number | null;
  totalHeartbeats: number;
  successfulHeartbeats: number;
  failedHeartbeats: number;
  reliabilityRate: number;
  overallScore: number;
}

export type AgentMetricsPeriod = "rolling_7d" | "rolling_30d" | "rolling_90d";
