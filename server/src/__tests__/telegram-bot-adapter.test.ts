import { describe, expect, it } from "vitest";
import { execute, testEnvironment } from "@paperclipai/adapter-telegram-bot/server";
import { parseTelegramBotStdoutLine } from "@paperclipai/adapter-telegram-bot/ui";
import type { AdapterExecutionContext } from "@paperclipai/adapter-utils";

function buildContext(config: Record<string, unknown>, overrides?: Partial<AdapterExecutionContext>): AdapterExecutionContext {
  return {
    runId: "run-tg-123",
    agent: { id: "agent-tg-1", companyId: "company-1", name: "Telegram Bot Agent", adapterType: "telegram_bot", adapterConfig: {} },
    runtime: { sessionId: null, sessionParams: null, sessionDisplayId: null, taskKey: null },
    config, context: {}, onLog: async () => {},
    ...overrides,
  };
}

describe("telegram bot adapter ui stdout parser", () => {
  it("parses incoming message lines", () => {
    const ts = "2026-03-08T10:00:00.000Z";
    expect(parseTelegramBotStdoutLine("[telegram-bot:message] Hello bot!", ts)).toEqual([{ kind: "user", ts, text: "Hello bot!" }]);
  });
  it("parses system info lines", () => {
    const ts = "2026-03-08T10:00:00.000Z";
    expect(parseTelegramBotStdoutLine("[telegram-bot] Polling for updates...", ts)).toEqual([{ kind: "system", ts, text: "Polling for updates..." }]);
  });
  it("returns stdout for unrecognized lines", () => {
    const ts = "2026-03-08T10:00:00.000Z";
    expect(parseTelegramBotStdoutLine("some random output", ts)).toEqual([{ kind: "stdout", ts, text: "some random output" }]);
  });
  it("returns empty for blank lines", () => {
    expect(parseTelegramBotStdoutLine("", "2026-03-08T10:00:00.000Z")).toEqual([]);
    expect(parseTelegramBotStdoutLine("   ", "2026-03-08T10:00:00.000Z")).toEqual([]);
  });
});

describe("telegram bot adapter execute", () => {
  it("fails when TELEGRAM_BOT_TOKEN is missing", async () => {
    const result = await execute(buildContext({}));
    expect(result.exitCode).toBe(1);
    expect(result.errorCode).toBe("telegram_token_missing");
  });
  it("processes a message passed via context", async () => {
    const logs: string[] = [];
    const result = await execute(buildContext({ token: "fake-token", timeoutSec: 5 }, {
      context: { telegramMessage: { update_id: 100, message_id: 1, chat_id: 42, chat_type: "private", from_id: 42, from_first_name: "Alice", from_username: "alice", text: "Hello from context!", date: 1709900000 } },
      onLog: async (_s, c) => { logs.push(c); },
    }));
    expect(result.exitCode).toBe(0);
    expect(result.timedOut).toBe(false);
    expect(result.provider).toBe("telegram");
    expect(result.sessionId).toBe("telegram:42");
    expect((result.resultJson as Record<string, unknown>).telegramChatId).toBe(42);
    expect((result.resultJson as Record<string, unknown>).incomingText).toBe("Hello from context!");
    expect(logs.some((l) => l.includes("Received message from chat 42"))).toBe(true);
    expect(logs.some((l) => l.includes("Hello from context!"))).toBe(true);
  });
  it("skips disallowed chat IDs", async () => {
    const result = await execute(buildContext({ token: "fake-token", allowedChatIds: ["999"] }, {
      context: { telegramMessage: { update_id: 101, message_id: 2, chat_id: 42, chat_type: "private", text: "Should be blocked", from_id: 42, from_first_name: "Bob" } },
    }));
    expect(result.exitCode).toBe(0);
    expect(result.summary).toContain("disallowed");
  });
  it("renders prompt template with telegram data", async () => {
    const result = await execute(buildContext({ token: "fake-token", promptTemplate: "Agent {{agent.name}} got message from {{telegramSender}}" }, {
      context: { telegramMessage: { update_id: 102, message_id: 3, chat_id: 42, chat_type: "private", text: "Test", from_id: 42, from_first_name: "Charlie", from_username: "charlie" } },
    }));
    expect(result.exitCode).toBe(0);
    expect(result.summary).toContain("Telegram Bot Agent");
    expect(result.summary).toContain("charlie");
  });
});

describe("telegram bot adapter testEnvironment", () => {
  it("fails when token is missing", async () => {
    const orig = process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_BOT_TOKEN;
    try {
      const result = await testEnvironment({ companyId: "company-1", adapterType: "telegram_bot", config: {} });
      expect(result.status).toBe("fail");
      expect(result.checks.some((c) => c.code === "telegram_token_missing")).toBe(true);
    } finally { if (orig !== undefined) process.env.TELEGRAM_BOT_TOKEN = orig; }
  });
  it("warns when no chat filter is set", async () => {
    const result = await testEnvironment({ companyId: "company-1", adapterType: "telegram_bot", config: { token: "invalid-token" } });
    expect(result.checks.some((c) => c.code === "telegram_chat_filter_open")).toBe(true);
  });
  it("reports configured chat filter", async () => {
    const result = await testEnvironment({ companyId: "company-1", adapterType: "telegram_bot", config: { token: "invalid-token", allowedChatIds: ["123", "456"] } });
    expect(result.checks.some((c) => c.code === "telegram_chat_filter_configured")).toBe(true);
  });
});
