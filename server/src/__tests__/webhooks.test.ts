import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import {
  WEBHOOK_EVENT_TYPES,
  WEBHOOK_DELIVERY_STATUSES,
  createWebhookEndpointSchema,
  updateWebhookEndpointSchema,
} from "@paperclipai/shared";

describe("webhook signature", () => {
  it("produces deterministic HMAC-SHA256 hex signatures", () => {
    const secret = "whsec_abc123";
    const payload = JSON.stringify({ event: "task.created", data: {} });
    const sig = createHmac("sha256", secret).update(payload).digest("hex");
    expect(sig).toMatch(/^[0-9a-f]{64}$/);
    const sig2 = createHmac("sha256", secret).update(payload).digest("hex");
    expect(sig).toBe(sig2);
  });

  it("different secrets produce different signatures", () => {
    const payload = JSON.stringify({ event: "task.created", data: {} });
    const sig1 = createHmac("sha256", "secret_a").update(payload).digest("hex");
    const sig2 = createHmac("sha256", "secret_b").update(payload).digest("hex");
    expect(sig1).not.toBe(sig2);
  });
});

describe("webhook retry delay", () => {
  function computeRetryDelay(attempt: number): number {
    return 1000 * Math.pow(2, attempt);
  }

  it("uses exponential backoff with base 1s", () => {
    expect(computeRetryDelay(0)).toBe(1000);
    expect(computeRetryDelay(1)).toBe(2000);
    expect(computeRetryDelay(2)).toBe(4000);
    expect(computeRetryDelay(3)).toBe(8000);
  });
});

describe("webhook event type constants", () => {
  it("includes all required event types", () => {
    const expected = [
      "task.created",
      "task.completed",
      "task.failed",
      "agent.started",
      "agent.stopped",
      "agent.budget_exceeded",
      "company.goal_updated",
    ];
    for (const eventType of expected) {
      expect(WEBHOOK_EVENT_TYPES).toContain(eventType);
    }
  });

  it("has exactly 7 event types", () => {
    expect(WEBHOOK_EVENT_TYPES).toHaveLength(7);
  });

  it("includes all required delivery statuses", () => {
    expect(WEBHOOK_DELIVERY_STATUSES).toContain("pending");
    expect(WEBHOOK_DELIVERY_STATUSES).toContain("delivered");
    expect(WEBHOOK_DELIVERY_STATUSES).toContain("failed");
  });
});

describe("webhook validator schemas", () => {
  it("validates a valid create payload", () => {
    const result = createWebhookEndpointSchema.safeParse({
      url: "https://example.com/webhook",
      events: ["task.created", "agent.started"],
    });
    expect(result.success).toBe(true);
  });

  it("rejects an invalid URL", () => {
    const result = createWebhookEndpointSchema.safeParse({
      url: "not-a-url",
      events: ["task.created"],
    });
    expect(result.success).toBe(false);
  });

  it("rejects empty events array", () => {
    const result = createWebhookEndpointSchema.safeParse({
      url: "https://example.com/webhook",
      events: [],
    });
    expect(result.success).toBe(false);
  });

  it("rejects invalid event types", () => {
    const result = createWebhookEndpointSchema.safeParse({
      url: "https://example.com/webhook",
      events: ["invalid.event"],
    });
    expect(result.success).toBe(false);
  });

  it("defaults enabled to true", () => {
    const result = createWebhookEndpointSchema.safeParse({
      url: "https://example.com/webhook",
      events: ["task.created"],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.enabled).toBe(true);
    }
  });

  it("allows setting enabled to false", () => {
    const result = createWebhookEndpointSchema.safeParse({
      url: "https://example.com/webhook",
      events: ["task.created"],
      enabled: false,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.enabled).toBe(false);
    }
  });

  it("allows partial update payload", () => {
    const result = updateWebhookEndpointSchema.safeParse({
      enabled: false,
    });
    expect(result.success).toBe(true);
  });

  it("allows updating only url", () => {
    const result = updateWebhookEndpointSchema.safeParse({
      url: "https://new-url.com/hook",
    });
    expect(result.success).toBe(true);
  });

  it("allows updating only events", () => {
    const result = updateWebhookEndpointSchema.safeParse({
      events: ["task.failed", "agent.stopped"],
    });
    expect(result.success).toBe(true);
  });

  it("allows empty update body", () => {
    const result = updateWebhookEndpointSchema.safeParse({});
    expect(result.success).toBe(true);
  });

  it("rejects invalid event types in update", () => {
    const result = updateWebhookEndpointSchema.safeParse({
      events: ["not.valid"],
    });
    expect(result.success).toBe(false);
  });

  it("allows all valid event types in create", () => {
    const result = createWebhookEndpointSchema.safeParse({
      url: "https://example.com/webhook",
      events: [...WEBHOOK_EVENT_TYPES],
    });
    expect(result.success).toBe(true);
  });
});

vi.mock("@paperclipai/db", () => ({
  webhookEndpoints: {
    companyId: "company_id",
    enabled: "enabled",
  },
  webhookDeliveryLogs: {
    id: "id",
    companyId: "company_id",
  },
}));

vi.mock("../services/live-events.js", () => ({
  publishLiveEvent: vi.fn(),
}));

describe("dispatchWebhookEvent", () => {
  let dispatchWebhookEvent: typeof import("../services/webhooks.js").dispatchWebhookEvent;
  let mockFetch: ReturnType<typeof vi.fn>;
  const { publishLiveEvent } = await import("../services/live-events.js");

  const ENDPOINT_ROW = {
    id: "ep-1",
    companyId: "c1",
    url: "https://example.com/hook",
    secret: "whsec_test123",
    events: ["task.created", "task.completed"],
    enabled: true,
    description: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const DELIVERY_LOG_ROW = {
    id: "dl-1",
    companyId: "c1",
    endpointId: "ep-1",
    eventType: "task.created",
    payload: { taskId: "t1" },
    status: "pending",
    httpStatus: null,
    responseBody: null,
    attempts: 0,
    maxAttempts: 3,
    lastAttemptAt: null,
    nextRetryAt: null,
    errorMessage: null,
    createdAt: new Date(),
  };

  function buildMockDb(opts: {
    endpoints?: typeof ENDPOINT_ROW[];
  }) {
    const endpoints = opts.endpoints ?? [ENDPOINT_ROW];

    const updateSetFn = vi.fn().mockReturnValue({
      where: vi.fn().mockResolvedValue([]),
    });

    return {
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockResolvedValue(endpoints),
        }),
      }),
      insert: vi.fn().mockReturnValue({
        values: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([DELIVERY_LOG_ROW]),
        }),
      }),
      update: vi.fn().mockReturnValue({
        set: updateSetFn,
      }),
    } as any;
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);
    const mod = await import("../services/webhooks.js");
    dispatchWebhookEvent = mod.dispatchWebhookEvent;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does nothing when no endpoints match the event", async () => {
    const db = buildMockDb({
      endpoints: [{ ...ENDPOINT_ROW, events: ["agent.started"] }],
    });

    await dispatchWebhookEvent(db, {
      companyId: "c1",
      eventType: "task.created",
      payload: { taskId: "t1" },
    });

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("does nothing when no enabled endpoints exist", async () => {
    const db = buildMockDb({ endpoints: [] });

    await dispatchWebhookEvent(db, {
      companyId: "c1",
      eventType: "task.created",
      payload: { taskId: "t1" },
    });

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("sends POST with correct headers on successful delivery", async () => {
    const db = buildMockDb({});

    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      text: () => Promise.resolve("OK"),
    });

    await dispatchWebhookEvent(db, {
      companyId: "c1",
      eventType: "task.created",
      payload: { taskId: "t1" },
    });

    await new Promise((r) => setTimeout(r, 200));

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, opts] = mockFetch.mock.calls[0];
    expect(url).toBe("https://example.com/hook");
    expect(opts.method).toBe("POST");
    expect(opts.headers["Content-Type"]).toBe("application/json");
    expect(opts.headers["X-Webhook-Event"]).toBe("task.created");
    expect(opts.headers["X-Webhook-Signature"]).toMatch(/^[0-9a-f]{64}$/);
    expect(opts.headers["X-Webhook-Delivery"]).toBe("dl-1");
    expect(opts.headers["User-Agent"]).toBe("Paperclip-Webhook/1.0");
  });

  it("includes the correct payload shape in the POST body", async () => {
    const db = buildMockDb({});

    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      text: () => Promise.resolve("OK"),
    });

    await dispatchWebhookEvent(db, {
      companyId: "c1",
      eventType: "task.created",
      payload: { taskId: "t1", title: "Fix bug" },
    });

    await new Promise((r) => setTimeout(r, 200));

    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body.event).toBe("task.created");
    expect(body.company_id).toBe("c1");
    expect(body.data).toEqual({ taskId: "t1", title: "Fix bug" });
    expect(body.id).toBe("dl-1");
    expect(typeof body.created_at).toBe("string");
  });

  it("publishes a live event on successful delivery", async () => {
    const db = buildMockDb({});

    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      text: () => Promise.resolve("OK"),
    });

    await dispatchWebhookEvent(db, {
      companyId: "c1",
      eventType: "task.completed",
      payload: { taskId: "t1" },
    });

    await new Promise((r) => setTimeout(r, 200));

    expect(publishLiveEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: "c1",
        type: "activity.logged",
        payload: expect.objectContaining({
          action: "webhook.delivered",
          endpointId: "ep-1",
          eventType: "task.completed",
        }),
      }),
    );
  });
});
