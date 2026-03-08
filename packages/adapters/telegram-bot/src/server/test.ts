import type { AdapterEnvironmentCheck, AdapterEnvironmentTestContext, AdapterEnvironmentTestResult } from "@paperclipai/adapter-utils";
import { asString, parseObject } from "@paperclipai/adapter-utils/server-utils";
import { TelegramBotClient, TelegramApiError } from "./telegram-api.js";

function summarizeStatus(checks: AdapterEnvironmentCheck[]): AdapterEnvironmentTestResult["status"] {
  if (checks.some((c) => c.level === "error")) return "fail";
  if (checks.some((c) => c.level === "warn")) return "warn";
  return "pass";
}

function resolveToken(config: Record<string, unknown>): string {
  const configToken = asString(config.token, "");
  if (configToken) return configToken;
  return process.env.TELEGRAM_BOT_TOKEN ?? "";
}

export async function testEnvironment(ctx: AdapterEnvironmentTestContext): Promise<AdapterEnvironmentTestResult> {
  const checks: AdapterEnvironmentCheck[] = [];
  const config = parseObject(ctx.config);
  const token = resolveToken(config);

  if (!token) {
    checks.push({ code: "telegram_token_missing", level: "error", message: "TELEGRAM_BOT_TOKEN is not set.", hint: "Set the TELEGRAM_BOT_TOKEN environment variable or configure token in adapter config." });
    return { adapterType: ctx.adapterType, status: summarizeStatus(checks), checks, testedAt: new Date().toISOString() };
  }

  checks.push({ code: "telegram_token_present", level: "info", message: "Telegram bot token is configured." });

  try {
    const client = new TelegramBotClient(token, 10_000);
    const me = await client.getMe();
    checks.push({ code: "telegram_api_reachable", level: "info", message: `Connected to Telegram as @${me.username ?? me.first_name} (id: ${me.id}).` });
  } catch (err) {
    if (err instanceof TelegramApiError && err.errorCode === 401) {
      checks.push({ code: "telegram_token_invalid", level: "error", message: "Telegram bot token is invalid (401 Unauthorized).", hint: "Verify the token with @BotFather on Telegram." });
    } else {
      checks.push({ code: "telegram_api_unreachable", level: "warn", message: err instanceof Error ? err.message : "Failed to reach Telegram API.", hint: "Check network connectivity to api.telegram.org." });
    }
  }

  if (config.allowedChatIds) {
    const ids = Array.isArray(config.allowedChatIds) ? config.allowedChatIds : [];
    checks.push({ code: "telegram_chat_filter_configured", level: "info", message: `Chat filter active: ${ids.length} allowed chat ID(s).` });
  } else {
    checks.push({ code: "telegram_chat_filter_open", level: "warn", message: "No allowedChatIds configured; bot will respond to all chats.", hint: "Set allowedChatIds to restrict which chats can interact with this agent." });
  }

  return { adapterType: ctx.adapterType, status: summarizeStatus(checks), checks, testedAt: new Date().toISOString() };
}
