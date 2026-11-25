import type {
  EmailsResponse,
  EmailJob,
  HealthResponse,
  ParsedCsvResponse,
  SendersResponse,
} from '../types/email';

export const API_BASE_URL =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ||
  'http://localhost:4000';

export const BULL_BOARD_URL = `${API_BASE_URL}/admin/queues`;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...init?.headers,
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function fetchEmails(params: {
  tab: 'scheduled' | 'sent';
  search?: string;
  sender?: string;
  page?: number;
  limit?: number;
}): Promise<EmailsResponse> {
  const qs = new URLSearchParams();
  qs.set('tab', params.tab);
  if (params.search) qs.set('search', params.search);
  if (params.sender) qs.set('sender', params.sender);
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  return request<EmailsResponse>(`/api/emails?${qs.toString()}`);
}

export function fetchSenders(): Promise<SendersResponse> {
  return request<SendersResponse>('/api/senders');
}

export function fetchHealth(): Promise<HealthResponse> {
  return request<HealthResponse>('/api/health');
}

export function parseCsvFile(file: File): Promise<ParsedCsvResponse> {
  const form = new FormData();
  form.append('file', file);
  return request<ParsedCsvResponse>('/api/emails/parse-csv', {
    method: 'POST',
    body: form,
  });
}

export function scheduleEmailBatch(payload: {
  senderId: string;
  subject: string;
  body: string;
  recipients: string[];
  startTime: string;
  delayBetweenMs: number;
  hourlyLimit: number;
  clientRequestId: string;
}): Promise<{
  batchId: string;
  scheduledCount: number;
  effectiveDelayMs: number;
  effectiveHourlyLimit: number;
}> {
  return request('/api/emails/schedule', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function cancelEmailJob(id: string): Promise<{ email: EmailJob }> {
  return request(`/api/emails/${id}/cancel`, {
    method: 'POST',
  });
}
