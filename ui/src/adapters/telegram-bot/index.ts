import type { UIAdapterModule } from "../types";
import { parseTelegramBotStdoutLine } from "@paperclipai/adapter-telegram-bot/ui";
import { buildTelegramBotConfig } from "@paperclipai/adapter-telegram-bot/ui";
import { TelegramBotConfigFields } from "./config-fields";

export const telegramBotUIAdapter: UIAdapterModule = {
  type: "telegram_bot",
  label: "Telegram Bot",
  parseStdoutLine: parseTelegramBotStdoutLine,
  ConfigFields: TelegramBotConfigFields,
  buildAdapterConfig: buildTelegramBotConfig,
};
