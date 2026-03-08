import { describe, it, expect } from "vitest";
import { BUILTIN_TEMPLATES, type BuiltinTemplate } from "../services/agent-template-data.js";

describe("agent-template service logic", () => {
  describe("template filtering", () => {
    function filterByCategory(
      templates: readonly BuiltinTemplate[],
      category: string,
    ): BuiltinTemplate[] {
      return templates.filter((t) => t.category === category);
    }

    function filterBySearch(
      templates: readonly BuiltinTemplate[],
      search: string,
    ): BuiltinTemplate[] {
      const lower = search.toLowerCase();
      return templates.filter(
        (t) =>
          t.name.toLowerCase().includes(lower) ||
          t.description.toLowerCase().includes(lower),
      );
    }

    it("filters templates by category=engineering", () => {
      const results = filterByCategory(BUILTIN_TEMPLATES, "engineering");
      expect(results.length).toBeGreaterThan(0);
      for (const t of results) {
        expect(t.category).toBe("engineering");
      }
    });

    it("filters templates by category=support", () => {
      const results = filterByCategory(BUILTIN_TEMPLATES, "support");
      expect(results).toHaveLength(1);
      expect(results[0].name).toBe("Customer Support");
    });

    it("returns empty when filtering unknown category", () => {
      const results = filterByCategory(BUILTIN_TEMPLATES, "nonexistent");
      expect(results).toHaveLength(0);
    });

    it("filters by search term matching name", () => {
      const results = filterBySearch(BUILTIN_TEMPLATES, "Code Reviewer");
      expect(results.length).toBeGreaterThanOrEqual(1);
      expect(results.some((t) => t.name === "Code Reviewer")).toBe(true);
    });

    it("filters by search term matching description", () => {
      const results = filterBySearch(BUILTIN_TEMPLATES, "pull requests");
      expect(results.length).toBeGreaterThanOrEqual(1);
      expect(results.some((t) => t.name === "Code Reviewer")).toBe(true);
    });

    it("search is case-insensitive", () => {
      const results = filterBySearch(BUILTIN_TEMPLATES, "DATA ANALYST");
      expect(results.length).toBeGreaterThanOrEqual(1);
      expect(results.some((t) => t.name === "Data Analyst")).toBe(true);
    });

    it("returns empty for search with no matches", () => {
      const results = filterBySearch(BUILTIN_TEMPLATES, "xyznonexistent");
      expect(results).toHaveLength(0);
    });
  });

  describe("template config validation", () => {
    it("all templates have non-negative budgets", () => {
      for (const t of BUILTIN_TEMPLATES) {
        expect(t.configJson.recommendedBudgetCents).toBeGreaterThanOrEqual(0);
        expect(Number.isInteger(t.configJson.recommendedBudgetCents)).toBe(true);
      }
    });

    it("all env vars use uppercase snake case", () => {
      for (const t of BUILTIN_TEMPLATES) {
        for (const envVar of t.configJson.requiredEnvVars) {
          expect(envVar).toMatch(/^[A-Z][A-Z0-9_]*$/);
        }
      }
    });

    it("all templates have a non-empty default prompt", () => {
      for (const t of BUILTIN_TEMPLATES) {
        expect(t.configJson.defaultPrompt.trim().length).toBeGreaterThan(0);
      }
    });
  });
});
