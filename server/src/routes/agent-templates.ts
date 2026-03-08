import { Router } from "express";
import type { Db } from "@paperclipai/db";
import { agentTemplateService } from "../services/index.js";
import { assertBoard, assertCompanyAccess } from "./authz.js";
import { unprocessable } from "../errors.js";

export function agentTemplateRoutes(db: Db) {
  const router = Router();
  const service = agentTemplateService(db);

  // List all templates (optional ?category= and ?search= query params)
  router.get("/agent-templates", async (req, res, next) => {
    try {
      const category = typeof req.query.category === "string" ? req.query.category : undefined;
      const search = typeof req.query.search === "string" ? req.query.search : undefined;
      const templates = await service.list({ category, search });
      res.json(templates);
    } catch (err) {
      next(err);
    }
  });

  // Get a single template by ID
  router.get("/agent-templates/:id", async (req, res, next) => {
    try {
      const template = await service.get(req.params.id);
      res.json(template);
    } catch (err) {
      next(err);
    }
  });

  // Create an agent from a template
  router.post("/agent-templates/:id/create-agent", async (req, res, next) => {
    try {
      assertBoard(req);
      const companyId = req.body.companyId;
      if (typeof companyId !== "string" || companyId.length === 0) {
        throw unprocessable("companyId is required");
      }
      await assertCompanyAccess(db, req, companyId);

      const overrides = {
        name: typeof req.body.name === "string" ? req.body.name : undefined,
        role: typeof req.body.role === "string" ? req.body.role : undefined,
        reportsTo: typeof req.body.reportsTo === "string" ? req.body.reportsTo : undefined,
      };

      const result = await service.createFromTemplate(req.params.id, companyId, overrides);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // Save a custom template
  router.post("/agent-templates", async (req, res, next) => {
    try {
      assertBoard(req);
      const { name, description, category, configJson } = req.body;

      if (typeof name !== "string" || name.trim().length === 0) {
        throw unprocessable("name is required");
      }
      if (typeof description !== "string" || description.trim().length === 0) {
        throw unprocessable("description is required");
      }
      if (typeof category !== "string" || category.trim().length === 0) {
        throw unprocessable("category is required");
      }
      if (typeof configJson !== "object" || configJson === null) {
        throw unprocessable("configJson is required");
      }
      if (typeof configJson.defaultPrompt !== "string" || configJson.defaultPrompt.trim().length === 0) {
        throw unprocessable("configJson.defaultPrompt is required");
      }
      if (typeof configJson.suggestedAdapter !== "string" || configJson.suggestedAdapter.trim().length === 0) {
        throw unprocessable("configJson.suggestedAdapter is required");
      }
      if (typeof configJson.recommendedBudgetCents !== "number" || !Number.isFinite(configJson.recommendedBudgetCents)) {
        throw unprocessable("configJson.recommendedBudgetCents must be a number");
      }
      if (!Array.isArray(configJson.requiredEnvVars)) {
        throw unprocessable("configJson.requiredEnvVars must be an array");
      }

      const template = await service.saveAsTemplate({
        name: name.trim(),
        description: description.trim(),
        category: category.trim(),
        configJson: {
          defaultPrompt: configJson.defaultPrompt.trim(),
          suggestedAdapter: configJson.suggestedAdapter.trim(),
          recommendedBudgetCents: Math.max(0, Math.floor(configJson.recommendedBudgetCents)),
          requiredEnvVars: configJson.requiredEnvVars.filter(
            (v: unknown): v is string => typeof v === "string",
          ),
        },
      });
      res.status(201).json(template);
    } catch (err) {
      next(err);
    }
  });

  // Seed built-in templates (POST /agent-templates/seed)
  router.post("/agent-templates/seed", async (_req, res, next) => {
    try {
      await service.seedBuiltins();
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
