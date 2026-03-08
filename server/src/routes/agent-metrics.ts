import { Router } from "express";
import type { Db } from "@paperclipai/db";
import type { AgentMetricsPeriod } from "@paperclipai/shared";
import { agentMetricsService } from "../services/index.js";
import { assertCompanyAccess } from "./authz.js";

const VALID_PERIODS = new Set(["rolling_7d", "rolling_30d", "rolling_90d"]);

function parsePeriod(raw: unknown): AgentMetricsPeriod {
  if (typeof raw === "string" && VALID_PERIODS.has(raw)) {
    return raw as AgentMetricsPeriod;
  }
  return "rolling_30d";
}

export function agentMetricsRoutes(db: Db) {
  const router = Router();
  const metrics = agentMetricsService(db);

  router.get("/companies/:companyId/agent-metrics/scorecards", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    const period = parsePeriod(req.query.period);
    const scorecards = await metrics.scorecards(companyId, period);
    res.json(scorecards);
  });

  router.post(
    "/companies/:companyId/agents/:agentId/metrics/snapshot",
    async (req, res) => {
      const companyId = req.params.companyId as string;
      assertCompanyAccess(req, companyId);
      const agentId = req.params.agentId as string;
      const period = parsePeriod(req.query.period);
      const snapshot = await metrics.snapshot(companyId, agentId, period);
      res.status(201).json(snapshot);
    },
  );

  router.get(
    "/companies/:companyId/agents/:agentId/metrics/history",
    async (req, res) => {
      const companyId = req.params.companyId as string;
      assertCompanyAccess(req, companyId);
      const agentId = req.params.agentId as string;
      const period = parsePeriod(req.query.period);
      const limit = Math.min(Number(req.query.limit) || 30, 100);
      const history = await metrics.history(companyId, agentId, period, limit);
      res.json(history);
    },
  );

  return router;
}
