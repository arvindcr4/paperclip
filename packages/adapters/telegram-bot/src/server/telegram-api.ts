export interface TelegramUser {
  id: number;
  is_bot: boolean;
  first_name: string;
  last_name?: string;
  username?: string;
}

export interface TelegramChat {
  id: number;
  type: "private" | "group" | "supergroup" | "channel";
  title?: string;
  username?: string;
  first_name?: string;
  last_name?: string;
}

export interface TelegramMessage {
  message_id: number;
  from?: TelegramUser;
  chat: TelegramChat;
  date: number;
  text?: string;
  reply_to_message?: TelegramMessage;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
}

interface TelegramApiResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
}

export class TelegramApiError extends Error {
  readonly errorCode: number | undefined;
  constructor(message: string, errorCode?: number) {
    super(message);
    this.name = "TelegramApiError";
    this.errorCode = errorCode;
  }
}

export class TelegramBotClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(token: string, timeoutMs = 30_000) {
    if (!token || token.trim().length === 0) {
      throw new TelegramApiError("TELEGRAM_BOT_TOKEN is required");
    }
    this.baseUrl = `https://api.telegram.org/bot${token}`;
    this.timeoutMs = timeoutMs;
  }

  private async request<T>(method: string, body?: Record<string, unknown>): Promise<T> {
    const url = `${this.baseUrl}/${method}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      const data = (await response.json()) as TelegramApiResponse<T>;
      if (!data.ok) {
        throw new TelegramApiError(data.description ?? `Telegram API error: ${method}`, data.error_code);
      }
      return data.result as T;
    } finally {
      clearTimeout(timer);
    }
  }

  async getMe(): Promise<TelegramUser> {
    return this.request<TelegramUser>("getMe");
  }

  async getUpdates(offset?: number, limit = 100, timeoutSec = 30): Promise<TelegramUpdate[]> {
    return this.request<TelegramUpdate[]>("getUpdates", {
      offset, limit, timeout: timeoutSec, allowed_updates: ["message"],
    });
  }

  async sendMessage(
    chatId: number | string,
    text: string,
    options?: { parseMode?: string; replyToMessageId?: number },
  ): Promise<TelegramMessage> {
    const body: Record<string, unknown> = { chat_id: chatId, text };
    if (options?.parseMode) body.parse_mode = options.parseMode;
    if (options?.replyToMessageId) body.reply_to_message_id = options.replyToMessageId;
    return this.request<TelegramMessage>("sendMessage", body);
  }
}
