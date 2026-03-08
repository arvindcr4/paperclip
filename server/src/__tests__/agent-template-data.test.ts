import { describe, it, expect } from "vitest";
import { BUILTIN_TEMPLATES } from "../services/agent-template-data.js";

describe("BUILTIN_TEMPLATES", () => {
  it("contains exactly 8 templates", () => {
    expect(BUILTIN_TEMPLATES).toHaveLength(8);
  });

  it("has unique names", () => {
    const names = BUILTIN_TEMPLATES.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("includes the expected template names", () => {
    const names = BUILTIN_TEMPLATES.map((t) => t.name);
    expect(names).toContain("Customer Support");
    expect(names).toContain("Code Reviewer");
    expect(names).toContain("Data Analyst");
    expect(names).toContain("Content Writer");
    expect(names).toContain("Researcher");
    expect(names).toContain("QA Tester");
    expect(names).toContain("DevOps Monitor");
    expect(names).toContain("Sales Assistant");
  });

  it.each(BUILTIN_TEMPLATES.map((t) => [t.name, t]))(
    "%s has valid config shape",
    (_name, template) => {
      const t = template as (typeof BUILTIN_TEMPLATES)[number];
      expect(typeof t.name).toBe("string");
      expect(t.name.length).toBeGreaterThan(0);
      expect(typeof t.description).toBe("string");
      expect(t.description.length).toBeGreaterThan(0);
      expect(typeof t.category).toBe("string");
      expect(t.category.length).toBeGreaterThan(0);

      const config = t.configJson;
      expect(typeof config.defaultPrompt).toBe("string");
      expect(config.defaultPrompt.length).toBeGreaterThan(0);
      expect(typeof config.suggestedAdapter).toBe("string");
      expect(config.suggestedAdapter.length).toBeGreaterThan(0);
      expect(typeof config.recommendedBudgetCents).toBe("number");
      expect(config.recommendedBudgetCents).toBeGreaterThan(0);
      expect(Array.isArray(config.requiredEnvVars)).toBe(true);
      expect(config.requiredEnvVars.length).toBeGreaterThan(0);
      for (const envVar of config.requiredEnvVars) {
        expect(typeof envVar).toBe("string");
        expect(envVar).toMatch(/^[A-Z_]+$/);
      }
    },
  );

  it("has valid categories", () => {
    const validCategories = new Set([
      "support",
      "engineering",
      "analytics",
      "content",
      "research",
      "operations",
      "sales",
    ]);
    for (const template of BUILTIN_TEMPLATES) {
      expect(validCategories.has(template.category)).toBe(true);
    }
  });

  it("has valid adapter types", () => {
    const validAdapters = new Set(["claude_local", "codex_local", "opencode_local", "cursor", "process"]);
    for (const template of BUILTIN_TEMPLATES) {
      expect(validAdapters.has(template.configJson.suggestedAdapter)).toBe(true);
    }
  });

  it("has reasonable budgets (between $10 and $500/mo)", () => {
    for (const template of BUILTIN_TEMPLATES) {
      const cents = template.configJson.recommendedBudgetCents;
      expect(cents).toBeGreaterThanOrEqual(1000);
      expect(cents).toBeLessThanOrEqual(50000);
    }
  });
});
