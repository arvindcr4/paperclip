import { api } from "./client";

export interface AgentTemplateConfig {
  defaultPrompt: string;
  suggestedAdapter: string;
  recommendedBudgetCents: number;
  requiredEnvVars: string[];
}

export interface AgentTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  configJson: AgentTemplateConfig;
  isBuiltin: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateFromTemplateResult {
  agent: Record<string, unknown>;
  template: AgentTemplate;
}

export const agentTemplatesApi = {
  list: (options?: { category?: string; search?: string }) => {
    const params = new URLSearchParams();
    if (options?.category) params.set("category", options.category);
    if (options?.search) params.set("search", options.search);
    const qs = params.toString();
    return api.get<AgentTemplate[]>(`/agent-templates${qs ? `?${qs}` : ""}`);
  },

  get: (id: string) => api.get<AgentTemplate>(`/agent-templates/${id}`),

  createFromTemplate: (
    templateId: string,
    data: {
      companyId: string;
      name?: string;
      role?: string;
      reportsTo?: string;
    },
  ) =>
    api.post<CreateFromTemplateResult>(
      `/agent-templates/${templateId}/create-agent`,
      data,
    ),

  save: (data: {
    name: string;
    description: string;
    category: string;
    configJson: AgentTemplateConfig;
  }) => api.post<AgentTemplate>("/agent-templates", data),

  seed: () => api.post<{ ok: boolean }>("/agent-templates/seed", {}),
};
