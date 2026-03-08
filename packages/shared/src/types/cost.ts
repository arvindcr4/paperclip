export interface CostEvent {
  id: string;
  companyId: string;
  agentId: string;
  issueId: string | null;
  projectId: string | null;
  goalId: string | null;
  billingCode: string | null;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costCents: number;
  occurredAt: Date;
  createdAt: Date;
}

export interface CostSummary {
  companyId: string;
  spendCents: number;
  budgetCents: number;
  utilizationPercent: number;
}

export interface CostByAgent {
  agentId: string;
  agentName: string | null;
  agentStatus: string | null;
  costCents: number;
  inputTokens: number;
  outputTokens: number;
  apiRunCount: number;
  subscriptionRunCount: number;
  subscriptionInputTokens: number;
  subscriptionOutputTokens: number;
}

export interface CostDaily {
  date: string;
  costCents: number;
  inputTokens: number;
  outputTokens: number;
}

export interface CostDailyByAgent {
  date: string;
  agentId: string;
  agentName: string | null;
  costCents: number;
}

export interface CostAgentBudget {
  agentId: string;
  agentName: string | null;
  budgetCents: number;
  spentCents: number;
  utilizationPercent: number;
}
