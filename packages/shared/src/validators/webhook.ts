import { z } from "zod";
import { WEBHOOK_EVENT_TYPES } from "../constants.js";

const webhookEventTypeSchema = z.enum(WEBHOOK_EVENT_TYPES);

export const createWebhookEndpointSchema = z.object({
  url: z.string().url(),
  events: z.array(webhookEventTypeSchema).min(1),
  enabled: z.boolean().default(true),
  description: z.string().optional(),
});

export const updateWebhookEndpointSchema = z.object({
  url: z.string().url().optional(),
  events: z.array(webhookEventTypeSchema).min(1).optional(),
  enabled: z.boolean().optional(),
  description: z.string().optional(),
});

export type CreateWebhookEndpoint = z.infer<typeof createWebhookEndpointSchema>;
export type UpdateWebhookEndpoint = z.infer<typeof updateWebhookEndpointSchema>;
