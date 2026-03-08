import type { CreateConfigValues } from "@paperclipai/adapter-utils";

export function buildTelegramBotConfig(v: CreateConfigValues): Record<string, unknown> {
  const ac: Record<string, unknown> = {};
  ac.timeoutSec = 30;
  ac.parseMode = "Markdown";
  if (v.promptTemplate) ac.promptTemplate = v.promptTemplate;
  return ac;
}
