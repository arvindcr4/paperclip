/**
 * Express routes for the Slack integration:
 *   POST /api/integrations/slack/commands   — handles /paperclip-status slash command
 */

import { Router } from "express";
import type { Db } from "@paperclipai/db";
import { eq } from "drizzle-orm";
import { companies } from "@paperclipai/db";
import { logger } from "../middleware/logger.js";
import type { SlackConfig } from "./slack-config.js";
import { verifySlackSignature } from "./slack-client.js";
import { buildStatusPayload } from "./slack-notifier.js";
import { formatStatus } from "./slack-formatter.js";

export function slackRoutes(db: Db, config: SlackConfig) {
  const router = Router();

  /**
   * POST /api/integrations/slack/commands
   *
   * Slack sends slash-command payloads as `application/x-www-form-urlencoded`.
   * We verify the request signature, parse the command, and respond
   * with a JSON Block Kit message.
   */
  router.post("/commands", async (req, res) => {
    // ── Signature verification ───────────────────────────────────────
    if (config.signingSecret) {
      const timestamp = req.headers["x-slack-request-timestamp"] as string | undefined;
      const signature = req.headers["x-slack-signature"] as string | undefined;

      if (!timestamp || !signature) {
        res.status(401).json({ error: "Missing Slack signature headers" });
        return;
      }

      // Express parses the body for us, but we need the raw body for verification.
      // The raw body must be captured by middleware before JSON/urlencoded parsing.
      const rawBody = (req as unknown as { rawBody?: string }).rawBody ?? "";

      if (!verifySlackSignature(config.signingSecret, timestamp, rawBody, signature)) {
        res.status(401).json({ error: "Invalid Slack signature" });
        return;
      }
    }

    const command = (req.body.command as string)?.trim();
    const text = (req.body.text as string)?.trim() ?? "";

    if (command !== "/paperclip-status") {
      res.status(200).json({
        response_type: "ephemeral",
        text: `Unknown command: ${command}`,
      });
      return;
    }

    try {
      // Determine which company to report on.
      // The user can pass a company name in the slash-command text,
      // or we fall back to the first company in the database.
      let companyId: string | null = null;
      if (text) {
        const [match] = await db
          .select({ id: companies.id })
          .from(companies)
          .where(eq(companies.name, text))
          .limit(1);
        companyId = match?.id ?? null;
      }

      if (!companyId) {
        const [first] = await db
          .select({ id: companies.id })
          .from(companies)
          .limit(1);
        companyId = first?.id ?? null;
      }

      if (!companyId) {
        res.status(200).json({
          response_type: "ephemeral",
          text: "No companies found in Paperclip.",
        });
        return;
      }

      const statusPayload = await buildStatusPayload(db, companyId);
      if (!statusPayload) {
        res.status(200).json({
          response_type: "ephemeral",
          text: "Could not build status — company not found.",
        });
        return;
      }

      const message = formatStatus(statusPayload);
      res.status(200).json({
        response_type: "in_channel",
        ...message,
      });
    } catch (err) {
      logger.error({ err }, "slack-routes: error handling /paperclip-status");
      res.status(200).json({
        response_type: "ephemeral",
        text: "An error occurred while fetching status. Check server logs.",
      });
    }
  });

  return router;
}
