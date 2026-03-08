export interface WebhookEndpoint {
  id: string;
  companyId: string;
  url: string;
  secret: string;
  events: string[];
  enabled: boolean;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface WebhookDeliveryLog {
  id: string;
  companyId: string;
  endpointId: string;
  eventType: string;
  payload: Record<string, unknown>;
  status: string;
  httpStatus: number | null;
  responseBody: string | null;
  attempts: number;
  maxAttempts: number;
  lastAttemptAt: Date | null;
  nextRetryAt: Date | null;
  errorMessage: string | null;
  createdAt: Date;
}
