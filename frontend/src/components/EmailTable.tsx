import React from 'react';
import {
  AlertCircle,
  Ban,
  Clock,
  ExternalLink,
  Inbox,
  MailCheck,
  Send,
} from 'lucide-react';
import type { EmailJob } from '../types/email';
import { StatusBadge } from './StatusBadge';

interface EmailTableProps {
  tab: 'scheduled' | 'sent';
  emails: EmailJob[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onSelectEmail: (email: EmailJob) => void;
  onCancelEmail: (id: string) => void;
  onCompose: () => void;
  cancellingId: string | null;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export const EmailTable: React.FC<EmailTableProps> = ({
  tab,
  emails,
  loading,
  error,
  onRetry,
  onSelectEmail,
  onCancelEmail,
  onCompose,
  cancellingId,
}) => {
  if (loading && emails.length === 0) {
    return (
      <div className="overflow-hidden rounded-xl border border-borderSubtle bg-surface">
        <div className="divide-y divide-borderSubtle">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="flex items-center gap-4 px-5 py-4">
              <div className="h-4 w-44 animate-pulse rounded bg-zinc-800" />
              <div className="h-4 flex-1 animate-pulse rounded bg-zinc-800" />
              <div className="h-4 w-32 animate-pulse rounded bg-zinc-800" />
              <div className="h-5 w-20 animate-pulse rounded-full bg-zinc-800" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-rose-500/25 bg-rose-500/5 px-6 py-14 text-center">
        <AlertCircle className="h-10 w-10 text-rose-400" />
        <h3 className="mt-3 text-sm font-semibold text-white">
          Unable to load {tab === 'scheduled' ? 'scheduled' : 'sent'} emails
        </h3>
        <p className="mt-1 max-w-md text-xs text-rose-200/80">{error}</p>
        <button
          onClick={onRetry}
          className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/15 px-4 py-2 text-xs font-medium text-rose-200 transition hover:bg-rose-500/25"
        >
          Try Again
        </button>
      </div>
    );
  }

  if (emails.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-borderSubtle bg-surface/50 px-6 py-16 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-zinc-800/80 text-zinc-400">
          {tab === 'scheduled' ? (
            <Inbox className="h-6 w-6" />
          ) : (
            <MailCheck className="h-6 w-6" />
          )}
        </div>
        <h3 className="mt-4 text-sm font-semibold text-white">
          {tab === 'scheduled'
            ? 'No scheduled emails in queue'
            : 'No sent emails yet'}
        </h3>
        <p className="mt-1 max-w-sm text-xs text-zinc-400">
          {tab === 'scheduled'
            ? 'Upload a CSV of recipients and schedule an outreach batch with custom delays and hourly limits.'
            : 'Once scheduled emails are processed by the BullMQ worker via Ethereal SMTP, they will appear here.'}
        </p>
        {tab === 'scheduled' && (
          <button
            onClick={onCompose}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-indigo-500"
          >
            <Send className="h-3.5 w-3.5" />
            Schedule First Email Batch
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-borderSubtle bg-surface shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-borderSubtle bg-canvas/60 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              <th className="px-5 py-3">Recipient</th>
              <th className="px-5 py-3">Subject</th>
              <th className="px-5 py-3">Sender</th>
              <th className="px-5 py-3">
                {tab === 'scheduled' ? 'Scheduled Time' : 'Sent Time'}
              </th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borderSubtle">
            {emails.map((email) => (
              <tr
                key={email.id}
                onClick={() => onSelectEmail(email)}
                className="cursor-pointer transition hover:bg-white/[0.03]"
              >
                <td className="px-5 py-3.5 font-medium text-zinc-100">
                  {email.recipientEmail}
                </td>
                <td className="max-w-xs px-5 py-3.5">
                  <div className="truncate font-medium text-zinc-200">
                    {email.subject}
                  </div>
                  <div className="truncate text-xs text-zinc-500">
                    {email.body}
                  </div>
                </td>
                <td className="px-5 py-3.5">
                  <div className="text-xs font-medium text-zinc-300">
                    {email.senderName}
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    {email.senderEmail}
                  </div>
                </td>
                <td className="whitespace-nowrap px-5 py-3.5 text-xs text-zinc-300">
                  <div className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-zinc-500" />
                    {tab === 'scheduled'
                      ? formatDateTime(email.scheduledAt)
                      : formatDateTime(email.sentAt)}
                  </div>
                  {email.rescheduledCount > 0 && (
                    <div className="mt-0.5 text-[11px] text-amber-400">
                      Rescheduled {email.rescheduledCount}x (limit)
                    </div>
                  )}
                </td>
                <td className="px-5 py-3.5">
                  <StatusBadge status={email.status} />
                </td>
                <td
                  className="px-5 py-3.5 text-right"
                  onClick={(e) => e.stopPropagation()}
                >
                  {tab === 'sent' && email.previewUrl ? (
                    <a
                      href={email.previewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20"
                    >
                      Ethereal
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : email.status === 'SCHEDULED' ||
                    email.status === 'RATE_LIMITED' ? (
                    <button
                      onClick={() => onCancelEmail(email.id)}
                      disabled={cancellingId === email.id}
                      className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800/70 px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-50"
                    >
                      <Ban className="h-3 w-3" />
                      {cancellingId === email.id ? 'Cancelling...' : 'Cancel'}
                    </button>
                  ) : (
                    <button
                      onClick={() => onSelectEmail(email)}
                      className="text-xs text-zinc-400 hover:text-zinc-200"
                    >
                      Inspect
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
