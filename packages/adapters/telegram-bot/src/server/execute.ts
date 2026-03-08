import type { AdapterExecutionContext, AdapterExecutionResult } from "@paperclipai/adapter-utils";
import { asString, asNumber, parseObject, buildPaperclipEnv, renderTemplate } from "@paperclipai/adapter-utils/server-utils";
import { TelegramBotClient, TelegramApiError } from "./telegram-api.js";
import type { TelegramUpdate } from "./telegram-api.js";

function resolveToken(config: Record<string, unknown>, env: Record<string, string>): string {
  const configToken = asString(config.token, "");
  if (configToken) return configToken;
  return env.TELEGRAM_BOT_TOKEN ?? "";
}

function resolveChatFilter(config: Record<string, unknown>): Set<string> | null {
  const raw = config.allowedChatIds;
  if (!raw) return null;
  const ids: string[] = [];
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (typeof entry === "string" || typeof entry === "number") ids.push(String(entry).trim());
    }
  } else if (typeof raw === "string") {
    ids.push(...raw.split(",").map((s) => s.trim()).filter(Boolean));
  }
  return ids.length > 0 ? new Set(ids) : null;
}

function isChatAllowed(chatId: number, filter: Set<string> | null): boolean {
  if (!filter) return true;
  return filter.has(String(chatId));
}

function formatTelegramMessageForPrompt(update: TelegramUpdate): string {
  const msg = update.message;
  if (!msg) return "";
  const senderName = msg.from ? [msg.from.first_name, msg.from.last_name].filter(Boolean).join(" ") : "Unknown";
  const senderUsername = msg.from?.username ? `@${msg.from.username}` : "";
  const chatTitle = msg.chat.title ?? (msg.chat.type === "private" ? "DM" : "Unknown chat");
  const text = msg.text ?? "(no text)";
  return [
    `Telegram message from ${senderName}${senderUsername ? ` (${senderUsername})` : ""}`,
    `Chat: ${chatTitle} (id: ${msg.chat.id}, type: ${msg.chat.type})`,
    `Message ID: ${msg.message_id}`,
    `Date: ${new Date(msg.date * 1000).toISOString()}`,
    "",
    text,
  ].join("\n");
}

export async function execute(ctx: AdapterExecutionContext): Promise<AdapterExecutionResult> {
  const { runId, agent, config, context, onLog, onMeta } = ctx;

  const paperclipEnv = buildPaperclipEnv(agent);
  const envConfig = parseObject(config.env);
  const mergedEnv: Record<string, string> = { ...paperclipEnv };
  for (const [key, value] of Object.entries(envConfig)) {
    if (typeof value === "string") mergedEnv[key] = value;
  }

  const token = resolveToken(config, { ...process.env as Record<string, string>, ...mergedEnv });
  if (!token) {
    return {
      exitCode: 1, signal: null, timedOut: false,
      errorMessage: "TELEGRAM_BOT_TOKEN is not set. Configure it as an environment variable or in adapter config.",
      errorCode: "telegram_token_missing",
    };
  }

  const timeoutSec = asNumber(config.timeoutSec, 30);
  const parseMode = asString(config.parseMode, "Markdown");
  const chatFilter = resolveChatFilter(config);
  const promptTemplate = asString(config.promptTemplate, [
    "You are agent {{agent.id}} ({{agent.name}}).",
    "A user sent a message via Telegram. Respond helpfully.",
    "", "{{telegramMessage}}",
  ].join("\n"));

  let client: TelegramBotClient;
  try {
    client = new TelegramBotClient(token, timeoutSec * 1000);
  } catch (err) {
    return {
      exitCode: 1, signal: null, timedOut: false,
      errorMessage: err instanceof Error ? err.message : "Failed to initialize Telegram client",
      errorCode: "telegram_init_error",
    };
  }

  if (onMeta) {
    await onMeta({ adapterType: "telegram_bot", command: "telegram-bot-api", context });
  }

  let telegramUpdate: TelegramUpdate | null = null;
  const contextMessage = parseObject(context.telegramMessage);

  if (contextMessage.chat_id && contextMessage.text) {
    telegramUpdate = {
      update_id: asNumber(contextMessage.update_id, 0),
      message: {
        message_id: asNumber(contextMessage.message_id, 0),
        chat: {
          id: asNumber(contextMessage.chat_id, 0),
          type: asString(contextMessage.chat_type, "private") as "private",
          title: asString(contextMessage.chat_title, ""),
          first_name: asString(contextMessage.from_first_name, ""),
        },
        date: asNumber(contextMessage.date, Math.floor(Date.now() / 1000)),
        text: asString(contextMessage.text, ""),
        ...(contextMessage.from_id ? {
          from: {
            id: asNumber(contextMessage.from_id, 0), is_bot: false,
            first_name: asString(contextMessage.from_first_name, "Unknown"),
            last_name: asString(contextMessage.from_last_name, ""),
            username: asString(contextMessage.from_username, ""),
          },
        } : {}),
      },
    };
  } else {
    try {
      await onLog("stdout", "[telegram-bot] Polling for Telegram updates...\n");
      const updates = await client.getUpdates(undefined, 1, timeoutSec);
      if (updates.length > 0) {
        telegramUpdate = updates[0] ?? null;
        if (telegramUpdate) await client.getUpdates(telegramUpdate.update_id + 1, 0, 0);
      }
    } catch (err) {
      const msg = err instanceof TelegramApiError ? err.message : "Failed to poll Telegram";
      await onLog("stderr", `[telegram-bot] Poll error: ${msg}\n`);
      return { exitCode: 1, signal: null, timedOut: false, errorMessage: msg, errorCode: "telegram_poll_error" };
    }
  }

  if (!telegramUpdate?.message?.text) {
    await onLog("stdout", "[telegram-bot] No pending message. Nothing to do.\n");
    return { exitCode: 0, signal: null, timedOut: false, summary: "No pending Telegram messages." };
  }

  const chatId = telegramUpdate.message.chat.id;
  if (!isChatAllowed(chatId, chatFilter)) {
    await onLog("stderr", `[telegram-bot] Chat ${chatId} is not in allowedChatIds. Skipping.\n`);
    return { exitCode: 0, signal: null, timedOut: false, summary: `Skipped message from disallowed chat ${chatId}.` };
  }

  const telegramMessageText = formatTelegramMessageForPrompt(telegramUpdate);
  await onLog("stdout", `[telegram-bot] Received message from chat ${chatId}\n`);
  await onLog("stdout", `[telegram-bot:message] ${telegramUpdate.message.text}\n`);

  const prompt = renderTemplate(promptTemplate, {
    agentId: agent.id, companyId: agent.companyId, runId,
    company: { id: agent.companyId }, agent,
    run: { id: runId, source: "telegram" }, context,
    telegramMessage: telegramMessageText,
    telegramChatId: String(chatId),
    telegramMessageId: String(telegramUpdate.message.message_id),
    telegramSender: telegramUpdate.message.from?.username ?? telegramUpdate.message.from?.first_name ?? "Unknown",
  });

  await onLog("stdout", `[telegram-bot] Prompt rendered (${prompt.length} chars)\n`);

  const responseText = asString(context.agentResponse, "");
  if (responseText) {
    try {
      await client.sendMessage(chatId, responseText, { parseMode, replyToMessageId: telegramUpdate.message.message_id });
      await onLog("stdout", `[telegram-bot] Sent response to chat ${chatId}\n`);
    } catch (err) {
      const msg = err instanceof TelegramApiError ? err.message : "Failed to send Telegram message";
      await onLog("stderr", `[telegram-bot] Send error: ${msg}\n`);
      return { exitCode: 1, signal: null, timedOut: false, errorMessage: msg, errorCode: "telegram_send_error" };
    }
  }

  return {
    exitCode: 0, signal: null, timedOut: false, summary: prompt,
    provider: "telegram",
    resultJson: {
      telegramChatId: chatId, telegramMessageId: telegramUpdate.message.message_id,
      telegramUpdateId: telegramUpdate.update_id, prompt,
      incomingText: telegramUpdate.message.text,
    },
    sessionParams: { chatId: String(chatId), lastUpdateId: String(telegramUpdate.update_id) },
    sessionId: `telegram:${chatId}`, sessionDisplayId: `telegram:${chatId}`,
  };
}

export async function sendTelegramResponse(input: {
  token: string; chatId: number | string; text: string;
  replyToMessageId?: number; parseMode?: string; timeoutMs?: number;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const client = new TelegramBotClient(input.token, input.timeoutMs ?? 30_000);
    await client.sendMessage(input.chatId, input.text, {
      parseMode: input.parseMode ?? "Markdown", replyToMessageId: input.replyToMessageId,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Failed to send Telegram message" };
  }
}
