export const type = "telegram_bot";
export const label = "Telegram Bot";

export const models: { id: string; label: string }[] = [];

export const agentConfigurationDoc = `# telegram_bot agent configuration

Adapter: telegram_bot

Use when:
- You want a Paperclip agent to communicate via Telegram.
- You need to receive Telegram messages as tasks and send agent responses back.

Don't use when:
- You need a full Telegram bot framework with inline keyboards, webhooks, etc.
- Your agent does not need Telegram integration.

Core fields:
- promptTemplate (string, optional): run prompt template including the Telegram message
- timeoutSec (number, optional): HTTP request timeout in seconds (default 30)
- allowedChatIds (string[], optional): restrict to specific Telegram chat IDs; empty = allow all
- pollingIntervalSec (number, optional): long-polling interval in seconds (default 1)
- parseMode (string, optional): Telegram message parse mode (Markdown, MarkdownV2, HTML; default Markdown)

Environment variables:
- TELEGRAM_BOT_TOKEN (string, required): Telegram Bot API token from @BotFather

Operational fields:
- timeoutSec (number, optional): run timeout in seconds
`;
