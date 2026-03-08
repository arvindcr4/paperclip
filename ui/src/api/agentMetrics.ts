import type { AgentScorecard, AgentPerformanceSnapshot, AgentMetricsPeriod } from "@paperclipai/shared";
import { api } from "./client";

export const agentMetricsApi = {
  scorecards: (companyId: string, period: AgentMetricsPeriod = "rolling_30d") =>
    api.get<AgentScorecard[]>(
      `/companies/${companyId}/agent-metrics/scorecards?period=${period}`,
    ),
  snapshot: (companyId: string, agentId: string, period: AgentMetricsPeriod = "rolling_30d") =>
    api.post<AgentPerformanceSnapshot>(
      `/companies/${companyId}/agents/${agentId}/metrics/snapshot?period=${period}`,
      {},
    ),
  history: (
    companyId: string,
    agentId: string,
    period: AgentMetricsPeriod = "rolling_30d",
    limit = 30,
  ) =>
    api.get<AgentPerformanceSnapshot[]>(
      `/companies/${companyId}/agents/${agentId}/metrics/history?period=${period}&limit=${limit}`,
    ),
};
