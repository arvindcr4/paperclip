CREATE TABLE IF NOT EXISTS "webhook_endpoints" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id"),
  "url" text NOT NULL,
  "secret" text NOT NULL,
  "events" jsonb NOT NULL,
  "enabled" boolean NOT NULL DEFAULT true,
  "description" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "webhook_endpoints_company_idx" ON "webhook_endpoints" ("company_id");
CREATE INDEX IF NOT EXISTS "webhook_endpoints_company_enabled_idx" ON "webhook_endpoints" ("company_id", "enabled");

CREATE TABLE IF NOT EXISTS "webhook_delivery_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id"),
  "endpoint_id" uuid NOT NULL REFERENCES "webhook_endpoints"("id"),
  "event_type" text NOT NULL,
  "payload" jsonb NOT NULL,
  "status" text NOT NULL DEFAULT 'pending',
  "http_status" integer,
  "response_body" text,
  "attempts" integer NOT NULL DEFAULT 0,
  "max_attempts" integer NOT NULL DEFAULT 3,
  "last_attempt_at" timestamp with time zone,
  "next_retry_at" timestamp with time zone,
  "error_message" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "webhook_delivery_logs_company_created_idx" ON "webhook_delivery_logs" ("company_id", "created_at");
CREATE INDEX IF NOT EXISTS "webhook_delivery_logs_endpoint_idx" ON "webhook_delivery_logs" ("endpoint_id");
CREATE INDEX IF NOT EXISTS "webhook_delivery_logs_status_idx" ON "webhook_delivery_logs" ("status");
