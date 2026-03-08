import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { postToWebhook, verifySlackSignature } from "../integrations/slack-client.js";
import crypto from "node:crypto";

describe("postToWebhook", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("posts JSON and returns ok on 200", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: () => Promise.resolve("ok"),
    });

    const result = await postToWebhook("https://hooks.slack.com/test", {
      text: "hello",
    });

    expect(result.ok).toBe(true);
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "https://hooks.slack.com/test",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
      }),
    );
  });

  it("returns error on non-200 response", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      text: () => Promise.resolve("invalid_token"),
    });

    const result = await postToWebhook("https://hooks.slack.com/test", {
      text: "hello",
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain("403");
    expect(result.error).toContain("invalid_token");
  });

  it("returns error on fetch failure", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("DNS lookup failed"));

    const result = await postToWebhook("https://hooks.slack.com/test", {
      text: "hello",
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain("DNS lookup failed");
  });
});

describe("verifySlackSignature", () => {
  const signingSecret = "test-signing-secret-1234";

  function makeSignature(timestamp: string, body: string): string {
    const baseString = `v0:${timestamp}:${body}`;
    const hmac = crypto
      .createHmac("sha256", signingSecret)
      .update(baseString)
      .digest("hex");
    return `v0=${hmac}`;
  }

  it("returns true for valid signature within time window", () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = "token=xyzzy&command=%2Fpaperclip-status";
    const signature = makeSignature(timestamp, body);

    expect(verifySlackSignature(signingSecret, timestamp, body, signature)).toBe(true);
  });

  it("returns false for tampered body", () => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = "token=xyzzy&command=%2Fpaperclip-status";
    const signature = makeSignature(timestamp, body);

    expect(
      verifySlackSignature(signingSecret, timestamp, body + "tampered", signature),
    ).toBe(false);
  });

  it("returns false for expired timestamp", () => {
    const fiveMinutesAgo = Math.floor(Date.now() / 1000) - 600; // 10 minutes ago
    const timestamp = String(fiveMinutesAgo);
    const body = "token=xyzzy";
    const signature = makeSignature(timestamp, body);

    expect(verifySlackSignature(signingSecret, timestamp, body, signature)).toBe(false);
  });
});
