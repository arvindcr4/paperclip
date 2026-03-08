import { eq, ilike, or, and } from "drizzle-orm";
import type { Db } from "@paperclipai/db";
import { agentTemplates, agents } from "@paperclipai/db";
import type { AgentTemplateConfig } from "@paperclipai/db";
import { notFound } from "../errors.js";
import { BUILTIN_TEMPLATES } from "./agent-template-data.js";

export function agentTemplateService(db: Db) {
  async function seedBuiltins(): Promise<void> {
    const existing = await db
      .select({ name: agentTemplates.name })
      .from(agentTemplates)
      .where(eq(agentTemplates.isBuiltin, true));

    const existingNames = new Set(existing.map((row) => row.name));

    const toInsert = BUILTIN_TEMPLATES.filter(
      (template) => !existingNames.has(template.name),
    );

    if (toInsert.length === 0) return;

    await db.insert(agentTemplates).values(
      toInsert.map((template) => ({
        name: template.name,
        description: template.description,
        category: template.category,
        configJson: template.configJson,
        isBuiltin: true,
      })),
    );
  }

  async function list(options?: { category?: string; search?: string }) {
    const conditions = [];

    if (options?.category) {
      conditions.push(eq(agentTemplates.category, options.category));
    }

    if (options?.search) {
      const pattern = `%${options.search}%`;
      conditions.push(
        or(
          ilike(agentTemplates.name, pattern),
          ilike(agentTemplates.description, pattern),
        )!,
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    return db.select().from(agentTemplates).where(whereClause);
  }

  async function get(id: string) {
    const row = await db
      .select()
      .from(agentTemplates)
      .where(eq(agentTemplates.id, id))
      .then((rows) => rows[0] ?? null);

    if (!row) throw notFound("Template not found");
    return row;
  }

  async function createFromTemplate(
    templateId: string,
    companyId: string,
    overrides?: {
      name?: string;
      role?: string;
      reportsTo?: string;
    },
  ) {
    const template = await get(templateId);
    const config = template.configJson as AgentTemplateConfig;

    const agentData = {
      companyId,
      name: overrides?.name ?? template.name,
      role: overrides?.role ?? "general",
      reportsTo: overrides?.reportsTo ?? null,
      adapterType: config.suggestedAdapter,
      adapterConfig: {} as Record<string, unknown>,
      runtimeConfig: {
        heartbeat: {
          enabled: true,
          intervalSec: 300,
          wakeOnDemand: true,
          cooldownSec: 10,
          maxConcurrentRuns: 1,
        },
        templateId: template.id,
        defaultPrompt: config.defaultPrompt,
      } as Record<string, unknown>,
      budgetMonthlyCents: config.recommendedBudgetCents,
    };

    const created = await db
      .insert(agents)
      .values(agentData)
      .returning()
      .then((rows) => rows[0]);

    return { agent: created, template };
  }

  async function saveAsTemplate(data: {
    name: string;
    description: string;
    category: string;
    configJson: AgentTemplateConfig;
  }) {
    const created = await db
      .insert(agentTemplates)
      .values({
        name: data.name,
        description: data.description,
        category: data.category,
        configJson: data.configJson,
        isBuiltin: false,
      })
      .returning()
      .then((rows) => rows[0]);

    return created;
  }

  return {
    seedBuiltins,
    list,
    get,
    createFromTemplate,
    saveAsTemplate,
  };
}
