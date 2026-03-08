import {
  pgTable,
  uuid,
  text,
  boolean,
  timestamp,
  jsonb,
  index,
} from "drizzle-orm/pg-core";

export interface AgentTemplateConfig {
  defaultPrompt: string;
  suggestedAdapter: string;
  recommendedBudgetCents: number;
  requiredEnvVars: string[];
}

export const agentTemplates = pgTable(
  "agent_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    category: text("category").notNull(),
    configJson: jsonb("config_json").$type<AgentTemplateConfig>().notNull(),
    isBuiltin: boolean("is_builtin").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    categoryIdx: index("agent_templates_category_idx").on(table.category),
    builtinIdx: index("agent_templates_builtin_idx").on(table.isBuiltin),
  }),
);
