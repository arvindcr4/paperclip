/**
 * Slack integration configuration. All values are sourced from environment
 * variables so no secrets leak into code or config files.
 */

export interface SlackConfig {
  /** Incoming-webhook URL for posting notifications. */
  webhookUrl: string | undefined;
  /** Slack app signing secret for verifying slash-command requests. */
  signingSecret: string | undefined;
  /** Whether the integration is enabled (requires at least webhookUrl). */
  enabled: boolean;
  /** Cron-style hour (0-23, UTC) when the daily summary fires. Default 9. */
  dailySummaryHourUtc: number;
}

export function loadSlackConfig(): SlackConfig {
  const webhookUrl = process.env.PAPERCLIP_SLACK_WEBHOOK_URL?.trim() || undefined;
  const signingSecret = process.env.PAPERCLIP_SLACK_SIGNING_SECRET?.trim() || undefined;
  const enabled = Boolean(webhookUrl);
  const dailySummaryHourUtc = Math.min(
    23,
    Math.max(0, Number(process.env.PAPERCLIP_SLACK_DAILY_SUMMARY_HOUR_UTC) || 9),
  );

  return { webhookUrl, signingSecret, enabled, dailySummaryHourUtc };
}
