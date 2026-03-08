export type HealthCheckStatus = "green" | "yellow" | "red";

export interface HealthCheckEntry {
  name: string;
  status: HealthCheckStatus;
  message: string;
  details?: Record<string, unknown>;
}

export interface CompanyHealthReport {
  companyId: string;
  overallStatus: HealthCheckStatus;
  checkedAt: string;
  checks: {
    agentHeartbeats: HealthCheckEntry;
    budget: HealthCheckEntry;
    staleTasks: HealthCheckEntry;
    database: HealthCheckEntry;
    apiKeys: HealthCheckEntry;
  };
  summary: {
    totalAgents: number;
    respondingAgents: number;
    unresponsiveAgents: number;
    budgetUsedPercent: number;
    staleTaskCount: number;
    agentsWithInvalidKeys: number;
  };
}
