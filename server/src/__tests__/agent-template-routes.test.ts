import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { agentTemplateRoutes } from "../routes/agent-templates.js";
import type { Db } from "@paperclipai/db";

// Minimal mock db that captures calls
function createMockDb(): Db {
  const mockRows: Record<string, unknown>[] = [];
  const mockQueryBuilder = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    then: vi.fn().mockImplementation((cb: (rows: unknown[]) => unknown) => {
      return Promise.resolve(cb ? cb(mockRows) : mockRows);
    }),
    [Symbol.iterator]: function* () {
      yield* mockRows;
    },
  };

  return {
    select: vi.fn().mockReturnValue(mockQueryBuilder),
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockReturnValue({
          then: vi.fn().mockImplementation((cb: (rows: unknown[]) => unknown) =>
            Promise.resolve(cb ? cb([{ id: "new-id", name: "test" }]) : []),
          ),
        }),
        onConflictDoNothing: vi.fn().mockReturnThis(),
      }),
    }),
    update: vi.fn().mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([]),
        }),
      }),
    }),
    delete: vi.fn().mockReturnValue({
      where: vi.fn().mockResolvedValue([]),
    }),
  } as unknown as Db;
}

function createApp(db: Db) {
  const app = express();
  app.use(express.json());
  // Inject a mock actor for auth routes
  app.use((req, _res, next) => {
    (req as express.Request & { actor: unknown }).actor = {
      type: "board",
      userId: "user-1",
      source: "test",
    };
    next();
  });
  app.use(agentTemplateRoutes(db));
  return app;
}

describe("agent-template routes", () => {
  let db: Db;
  let app: ReturnType<typeof express>;

  beforeEach(() => {
    db = createMockDb();
    app = createApp(db);
  });

  describe("GET /agent-templates", () => {
    it("returns 200 with an array", async () => {
      const res = await request(app).get("/agent-templates");
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it("passes category query param through", async () => {
      const res = await request(app).get("/agent-templates?category=engineering");
      expect(res.status).toBe(200);
    });

    it("passes search query param through", async () => {
      const res = await request(app).get("/agent-templates?search=code");
      expect(res.status).toBe(200);
    });
  });

  describe("POST /agent-templates/seed", () => {
    it("returns 200 with ok", async () => {
      const res = await request(app).post("/agent-templates/seed").send({});
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ok: true });
    });
  });

  describe("POST /agent-templates", () => {
    it("returns 422 when name is missing", async () => {
      const res = await request(app).post("/agent-templates").send({
        description: "test",
        category: "support",
        configJson: {
          defaultPrompt: "prompt",
          suggestedAdapter: "claude_local",
          recommendedBudgetCents: 1000,
          requiredEnvVars: [],
        },
      });
      expect(res.status).toBe(422);
    });

    it("returns 422 when description is missing", async () => {
      const res = await request(app).post("/agent-templates").send({
        name: "test",
        category: "support",
        configJson: {
          defaultPrompt: "prompt",
          suggestedAdapter: "claude_local",
          recommendedBudgetCents: 1000,
          requiredEnvVars: [],
        },
      });
      expect(res.status).toBe(422);
    });

    it("returns 422 when configJson is missing", async () => {
      const res = await request(app).post("/agent-templates").send({
        name: "test",
        description: "test desc",
        category: "support",
      });
      expect(res.status).toBe(422);
    });

    it("returns 422 when configJson.defaultPrompt is missing", async () => {
      const res = await request(app).post("/agent-templates").send({
        name: "test",
        description: "test desc",
        category: "support",
        configJson: {
          suggestedAdapter: "claude_local",
          recommendedBudgetCents: 1000,
          requiredEnvVars: [],
        },
      });
      expect(res.status).toBe(422);
    });

    it("returns 201 with valid data", async () => {
      const res = await request(app).post("/agent-templates").send({
        name: "My Template",
        description: "A custom template",
        category: "support",
        configJson: {
          defaultPrompt: "You are a helpful agent",
          suggestedAdapter: "claude_local",
          recommendedBudgetCents: 2000,
          requiredEnvVars: ["API_KEY"],
        },
      });
      expect(res.status).toBe(201);
    });
  });
});
