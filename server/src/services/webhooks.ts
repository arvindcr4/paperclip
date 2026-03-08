import { createHmac, randomBytes } from "node:crypto";
import { eq, and, desc } from "drizzle-orm";
import type { Db } from "@paperclipai/db";
import { webhookEndpoints, webhookDeliveryLogs } from "@paperclipai/db";
import { publishLiveEvent } from "./live-events.js";

function generateSecret(): string {
  return `whsec_${randomBytes(24).toString("hex")}`;
}

function computeSignature(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

function computeRetryDelay(attempt: number): number {
  return 1000 * Math.pow(2, attempt);
}

export function webhookService(db: Db) {
  return {
    listEndpoints: (companyId: string) =>
      db
        .select()
        .from(webhookEndpoints)
        .where(eq(webhookEndpoints.companyId, companyId)),

    getEndpointById: (id: string) =>
      db
        .select()
        .from(webhookEndpoints)
        .where(eq(webhookEndpoints.id, id))
        .then((rows) => rows[0] ?? null),

    createEndpoint: async (data: {
      companyId: string;
      url: string;
      events: string[];
      enabled: boolean;
      description?: string;
    }) => {
      const secret = generateSecret();
      const rows = await db
        .insert(webhookEndpoints)
        .values({
          companyId: data.companyId,
          url: data.url,
          secret,
          events: data.events,
          enabled: data.enabled,
          description: data.description ?? null,
        })
        .returning();
      return rows[0];
    },

    updateEndpoint: (
      id: string,
      data: Partial<{
        url: string;
        events: string[];
        enabled: boolean;
        description: string;
      }>,
    ) =>
      db
        .update(webhookEndpoints)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(webhookEndpoints.id, id))
        .returning()
        .then((rows) => rows[0] ?? null),

    deleteEndpoint: async (id: string) => {
      await db.delete(webhookDeliveryLogs).where(eq(webhookDeliveryLogs.endpointId, id));
      const rows = await db
        .delete(webhookEndpoints)
        .where(eq(webhookEndpoints.id, id))
        .returning();
      return rows[0] ?? null;
    },

    rotateSecret: async (id: string) => {
      const newSecret = generateSecret();
      const rows = await db
        .update(webhookEndpoints)
        .set({ secret: newSecret, updatedAt: new Date() })
        .where(eq(webhookEndpoints.id, id))
        .returning();
      return rows[0] ?? null;
    },

    listDeliveryLogs: (companyId: string, endpointId?: string) => {
      if (endpointId) {
        return db
          .select()
          .from(webhookDeliveryLogs)
          .where(
            and(
              eq(webhookDeliveryLogs.companyId, companyId),
              eq(webhookDeliveryLogs.endpointId, endpointId),
            ),
          )
          .orderBy(desc(webhookDeliveryLogs.createdAt))
          .limit(100);
      }
      return db
        .select()
        .from(webhookDeliveryLogs)
        .where(eq(webhookDeliveryLogs.companyId, companyId))
        .orderBy(desc(webhookDeliveryLogs.createdAt))
        .limit(100);
    },

    getDeliveryLogById: (id: string) =>
      db
        .select()
        .from(webhookDeliveryLogs)
        .where(eq(webhookDeliveryLogs.id, id))
        .then((rows) => rows[0] ?? null),
  };
}

export async function dispatchWebhookEvent(
  db: Db,
  input: {
    companyId: string;
    eventType: string;
    payload: Record<string, unknown>;
  },
) {
  const endpoints = await db
    .select()
    .from(webhookEndpoints)
    .where(
      and(
        eq(webhookEndpoints.companyId, input.companyId),
        eq(webhookEndpoints.enabled, true),
      ),
    );

  const matching = endpoints.filter((ep) =>
    (ep.events as string[]).includes(input.eventType),
  );

  if (matching.length === 0) return;

  for (const endpoint of matching) {
    const logRows = await db
      .insert(webhookDeliveryLogs)
      .values({
        companyId: input.companyId,
        endpointId: endpoint.id,
        eventType: input.eventType,
        payload: input.payload,
        status: "pending",
        attempts: 0,
        maxAttempts: 3,
      })
      .returning();

    const deliveryLog = logRows[0];

    attemptDelivery(db, endpoint, deliveryLog, input).catch((err) => {
      console.error("[webhook] Unhandled delivery error:", err);
    });
  }
}

async function attemptDelivery(
  db: Db,
  endpoint: {
    id: string;
    url: string;
    secret: string;
  },
  deliveryLog: {
    id: string;
    maxAttempts: number;
  },
  input: {
    companyId: string;
    eventType: string;
    payload: Record<string, unknown>;
  },
) {
  const body = JSON.stringify({
    id: deliveryLog.id,
    event: input.eventType,
    company_id: input.companyId,
    data: input.payload,
    created_at: new Date().toISOString(),
  });

  const signature = computeSignature(endpoint.secret, body);

  const maxAttempts = deliveryLog.maxAttempts;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (attempt > 0) {
      const delay = computeRetryDelay(attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }

    try {
      const response = await fetch(endpoint.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Webhook-Signature": signature,
          "X-Webhook-Event": input.eventType,
          "X-Webhook-Delivery": deliveryLog.id,
          "User-Agent": "Paperclip-Webhook/1.0",
        },
        body,
        signal: AbortSignal.timeout(10000),
      });

      const responseText = await response.text();

      await db
        .update(webhookDeliveryLogs)
        .set({
          status: response.ok ? "delivered" : "failed",
          httpStatus: response.status,
          responseBody: responseText.slice(0, 2000),
          attempts: attempt + 1,
          lastAttemptAt: new Date(),
          nextRetryAt: null,
        })
        .where(eq(webhookDeliveryLogs.id, deliveryLog.id));

      if (response.ok) {
        publishLiveEvent({
          companyId: input.companyId,
          type: "activity.logged",
          payload: {
            action: "webhook.delivered",
            endpointId: endpoint.id,
            eventType: input.eventType,
            deliveryLogId: deliveryLog.id,
          },
        });
        return;
      }
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : String(err);

      const isLastAttempt = attempt + 1 >= maxAttempts;

      await db
        .update(webhookDeliveryLogs)
        .set({
          status: isLastAttempt ? "failed" : "pending",
          attempts: attempt + 1,
          lastAttemptAt: new Date(),
          nextRetryAt: isLastAttempt
            ? null
            : new Date(Date.now() + computeRetryDelay(attempt)),
          errorMessage,
        })
        .where(eq(webhookDeliveryLogs.id, deliveryLog.id));

      if (isLastAttempt) {
        publishLiveEvent({
          companyId: input.companyId,
          type: "activity.logged",
          payload: {
            action: "webhook.failed",
            endpointId: endpoint.id,
            eventType: input.eventType,
            deliveryLogId: deliveryLog.id,
            error: errorMessage,
          },
        });
        return;
      }
    }
  }
}
