import { Router } from "express";
import type { Db } from "@paperclipai/db";
import { healthCheckService } from "../services/health-check.js";
import { assertCompanyAccess } from "./authz.js";

export function healthCheckRoutes(db: Db) {
  const router = Router();
  const svc = healthCheckService(db);

  router.get("/companies/:companyId/health", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    const report = await svc.check(companyId);
    res.json(report);
  });

  return router;
}
