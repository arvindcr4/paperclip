import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadSlackConfig } from "../integrations/slack-config.js";

describe("loadSlackConfig", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.PAPERCLIP_SLACK_WEBHOOK_URL;
    delete process.env.PAPERCLIP_SLACK_SIGNING_SECRET;
    delete process.env.PAPERCLIP_SLACK_DAILY_SUMMARY_HOUR_UTC;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("returns disabled config when no env vars are set", () => {
    const config = loadSlackConfig();
    expect(config.enabled).toBe(false);
    expect(config.webhookUrl).toBeUndefined();
    expect(config.signingSecret).toBeUndefined();
    expect(config.dailySummaryHourUtc).toBe(9);
  });

  it("enables integration when webhook URL is set", () => {
    process.env.PAPERCLIP_SLACK_WEBHOOK_URL = "https://hooks.slack.com/services/T00/B00/xxxx";
    const config = loadSlackConfig();
    expect(config.enabled).toBe(true);
    expect(config.webhookUrl).toBe("https://hooks.slack.com/services/T00/B00/xxxx");
  });

  it("reads signing secret", () => {
    process.env.PAPERCLIP_SLACK_WEBHOOK_URL = "https://hooks.slack.com/test";
    process.env.PAPERCLIP_SLACK_SIGNING_SECRET = "my-secret";
    const config = loadSlackConfig();
    expect(config.signingSecret).toBe("my-secret");
  });

  it("parses daily summary hour with clamping", () => {
    process.env.PAPERCLIP_SLACK_WEBHOOK_URL = "https://hooks.slack.com/test";
    process.env.PAPERCLIP_SLACK_DAILY_SUMMARY_HOUR_UTC = "14";
    expect(loadSlackConfig().dailySummaryHourUtc).toBe(14);

    process.env.PAPERCLIP_SLACK_DAILY_SUMMARY_HOUR_UTC = "30";
    expect(loadSlackConfig().dailySummaryHourUtc).toBe(23);

    process.env.PAPERCLIP_SLACK_DAILY_SUMMARY_HOUR_UTC = "-5";
    expect(loadSlackConfig().dailySummaryHourUtc).toBe(0);
  });

  it("trims whitespace-only webhook URL to undefined", () => {
    process.env.PAPERCLIP_SLACK_WEBHOOK_URL = "   ";
    const config = loadSlackConfig();
    expect(config.enabled).toBe(false);
    expect(config.webhookUrl).toBeUndefined();
  });
});
