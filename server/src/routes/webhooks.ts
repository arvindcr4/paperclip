import { Router } from "express";
import type { Db } from "@paperclipai/db";
import {
  createWebhookEndpointSchema,
  updateWebhookEndpointSchema,
} from "@paperclipai/shared";
import { validate } from "../middleware/validate.js";
import { webhookService } from "../services/webhooks.js";
import { logActivity } from "../services/activity-log.js";
import { assertBoard, assertCompanyAccess, getActorInfo } from "./authz.js";

export function webhookRoutes(db: Db) {
  const router = Router();
  const svc = webhookService(db);

  router.get("/companies/:companyId/webhooks", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    const endpoints = await svc.listEndpoints(companyId);
    res.json(
      endpoints.map(({ secret: _secret, ...rest }) => rest),
    );
  });

  router.get("/webhooks/:id", async (req, res) => {
    const id = req.params.id as string;
    const endpoint = await svc.getEndpointById(id);
    if (!endpoint) {
      res.status(404).json({ error: "Webhook endpoint not found" });
      return;
    }
    assertCompanyAccess(req, endpoint.companyId);
    const { secret: _secret, ...rest } = endpoint;
    res.json(rest);
  });

  router.post(
    "/companies/:companyId/webhooks",
    validate(createWebhookEndpointSchema),
    async (req, res) => {
      const companyId = req.params.companyId as string;
      assertBoard(req);
      assertCompanyAccess(req, companyId);
      const { actorType, actorId } = getActorInfo(req);

      const endpoint = await svc.createEndpoint({
        companyId,
        ...req.body,
      });

      await logActivity(db, {
        companyId,
        actorType,
        actorId,
        action: "webhook_endpoint.created",
        entityType: "webhook_endpoint",
        entityId: endpoint.id,
        details: { url: endpoint.url, events: endpoint.events },
      });

      res.status(201).json(endpoint);
    },
  );

  router.patch(
    "/webhooks/:id",
    validate(updateWebhookEndpointSchema),
    async (req, res) => {
      const id = req.params.id as string;
      const existing = await svc.getEndpointById(id);
      if (!existing) {
        res.status(404).json({ error: "Webhook endpoint not found" });
        return;
      }
      assertBoard(req);
      assertCompanyAccess(req, existing.companyId);
      const { actorType, actorId } = getActorInfo(req);

      const updated = await svc.updateEndpoint(id, req.body);

      await logActivity(db, {
        companyId: existing.companyId,
        actorType,
        actorId,
        action: "webhook_endpoint.updated",
        entityType: "webhook_endpoint",
        entityId: id,
        details: req.body,
      });

      if (updated) {
        const { secret: _secret, ...rest } = updated;
        res.json(rest);
      } else {
        res.status(404).json({ error: "Webhook endpoint not found" });
      }
    },
  );

  router.delete("/webhooks/:id", async (req, res) => {
    const id = req.params.id as string;
    const existing = await svc.getEndpointById(id);
    if (!existing) {
      res.status(404).json({ error: "Webhook endpoint not found" });
      return;
    }
    assertBoard(req);
    assertCompanyAccess(req, existing.companyId);
    const { actorType, actorId } = getActorInfo(req);

    await svc.deleteEndpoint(id);

    await logActivity(db, {
      companyId: existing.companyId,
      actorType,
      actorId,
      action: "webhook_endpoint.deleted",
      entityType: "webhook_endpoint",
      entityId: id,
      details: { url: existing.url },
    });

    res.status(204).end();
  });

  router.post("/webhooks/:id/rotate-secret", async (req, res) => {
    const id = req.params.id as string;
    const existing = await svc.getEndpointById(id);
    if (!existing) {
      res.status(404).json({ error: "Webhook endpoint not found" });
      return;
    }
    assertBoard(req);
    assertCompanyAccess(req, existing.companyId);
    const { actorType, actorId } = getActorInfo(req);

    const rotated = await svc.rotateSecret(id);

    await logActivity(db, {
      companyId: existing.companyId,
      actorType,
      actorId,
      action: "webhook_endpoint.secret_rotated",
      entityType: "webhook_endpoint",
      entityId: id,
      details: {},
    });

    if (rotated) {
      res.json({ secret: rotated.secret });
    } else {
      res.status(404).json({ error: "Webhook endpoint not found" });
    }
  });

  router.get("/companies/:companyId/webhook-deliveries", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    const endpointId = req.query.endpointId as string | undefined;
    const logs = await svc.listDeliveryLogs(companyId, endpointId);
    res.json(logs);
  });

  router.get("/webhook-deliveries/:id", async (req, res) => {
    const id = req.params.id as string;
    const log = await svc.getDeliveryLogById(id);
    if (!log) {
      res.status(404).json({ error: "Delivery log not found" });
      return;
    }
    assertCompanyAccess(req, log.companyId);
    res.json(log);
  });

  return router;
}
