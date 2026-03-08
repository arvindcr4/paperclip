import type { AdapterConfigFieldsProps } from "../types";
import { Field, DraftInput, help } from "../../components/agent-config-primitives";

const inputClass = "w-full rounded-md border border-border px-2.5 py-1.5 bg-transparent outline-none text-sm font-mono placeholder:text-muted-foreground/40";

function parseAllowedChatIds(value: unknown): string {
  if (Array.isArray(value)) return value.filter((e): e is string | number => typeof e === "string" || typeof e === "number").map(String).join(", ");
  return typeof value === "string" ? value : "";
}

export function TelegramBotConfigFields({ isCreate, values, set, config, eff, mark }: AdapterConfigFieldsProps) {
  return (
    <>
      <Field label="Parse Mode">
        <select
          value={isCreate ? "Markdown" : eff("adapterConfig", "parseMode", String(config.parseMode ?? "Markdown"))}
          onChange={(e) => { if (!isCreate) mark("adapterConfig", "parseMode", e.target.value); }}
          className={inputClass}
        >
          <option value="Markdown">Markdown</option>
          <option value="MarkdownV2">MarkdownV2</option>
          <option value="HTML">HTML</option>
        </select>
      </Field>
      {!isCreate && (
        <>
          <Field label="Timeout (seconds)">
            <DraftInput value={eff("adapterConfig", "timeoutSec", String(config.timeoutSec ?? "30"))} onCommit={(v) => { const p = Number.parseInt(v.trim(), 10); mark("adapterConfig", "timeoutSec", Number.isFinite(p) && p > 0 ? p : undefined); }} immediate className={inputClass} placeholder="30" />
          </Field>
          <Field label="Allowed chat IDs (comma-separated)">
            <DraftInput value={eff("adapterConfig", "allowedChatIds", parseAllowedChatIds(config.allowedChatIds))} onCommit={(v) => { const p = v.split(",").map((e) => e.trim()).filter(Boolean); mark("adapterConfig", "allowedChatIds", p.length > 0 ? p : undefined); }} immediate className={inputClass} placeholder="Leave empty to allow all chats" />
          </Field>
          <Field label="Prompt Template" hint={help.promptTemplate}>
            <DraftInput value={eff("adapterConfig", "promptTemplate", String(config.promptTemplate ?? ""))} onCommit={(v) => mark("adapterConfig", "promptTemplate", v || undefined)} immediate className={inputClass} placeholder="You are agent {{agent.id}}..." />
          </Field>
          <Field label="Environment">
            <div className="text-xs text-muted-foreground leading-relaxed">
              Set <code className="font-mono text-foreground/70">TELEGRAM_BOT_TOKEN</code> as an environment variable on the Paperclip server. Obtain a token from <a href="https://t.me/BotFather" target="_blank" rel="noopener noreferrer" className="underline">@BotFather</a> on Telegram.
            </div>
          </Field>
        </>
      )}
    </>
  );
}
