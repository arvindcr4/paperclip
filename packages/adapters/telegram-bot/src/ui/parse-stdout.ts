import type { TranscriptEntry } from "@paperclipai/adapter-utils";

export function parseTelegramBotStdoutLine(line: string, ts: string): TranscriptEntry[] {
  const trimmed = line.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[telegram-bot:message]")) {
    return [{ kind: "user", ts, text: trimmed.replace(/^\[telegram-bot:message\]\s*/, "") }];
  }
  if (trimmed.startsWith("[telegram-bot]")) {
    return [{ kind: "system", ts, text: trimmed.replace(/^\[telegram-bot\]\s*/, "") }];
  }
  return [{ kind: "stdout", ts, text: trimmed }];
}
