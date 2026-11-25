export type EmailStatus =
  | 'SCHEDULED'
  | 'PROCESSING'
  | 'RATE_LIMITED'
  | 'SENT'
  | 'FAILED'
  | 'CANCELLED';

export interface EmailJob {
  id: string;
  idempotencyKey: string;
  batchId: string | null;
  senderId: string;
  senderEmail: string;
  senderName: string;
  recipientEmail: string;
  subject: string;
  body: string;
  scheduledAt: string;
  originalSchedule: string;
  delayBetweenMs: number;
  hourlyLimit: number;
  status: EmailStatus;
  attempts: number;
  rescheduledCount: number;
  bullJobId: string | null;
  etherealMessageId: string | null;
  previewUrl: string | null;
  errorMessage: string | null;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SenderAccount {
  id: string;
  name: string;
  email: string;
  sentThisHour: number;
  defaultHourlyLimit: number;
  minDelayMs: number;
}

export interface SendersResponse {
  senders: SenderAccount[];
  config: {
    workerConcurrency: number;
    minDelayBetweenEmailsMs: number;
    defaultHourlyLimit: number;
  };
}

export interface EmailsResponse {
  emails: EmailJob[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  summary: {
    scheduledTabCount: number;
    sentTabCount: number;
    statusCounts: Record<EmailStatus, number>;
  };
}

export interface ParsedCsvResponse {
  fileName: string;
  emails: string[];
  invalidEntries: string[];
  totalRows: number;
}

export interface HealthResponse {
  status: string;
  postgres: string;
  redis: string;
  queue: {
    waiting?: number;
    delayed?: number;
    active?: number;
    completed?: number;
    failed?: number;
  };
  workerConcurrency: number;
  minDelayBetweenEmailsMs: number;
  defaultHourlyLimit: number;
}
