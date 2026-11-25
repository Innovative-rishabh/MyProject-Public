import React from 'react';
import { ExternalLink, X } from 'lucide-react';
import type { EmailJob } from '../types/email';
import { StatusBadge } from './StatusBadge';

interface EmailDetailModalProps {
  email: EmailJob | null;
  onClose: () => void;
}

export const EmailDetailModal: React.FC<EmailDetailModalProps> = ({
  email,
  onClose,
}) => {
  if (!email) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl rounded-2xl border border-borderSubtle bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-borderSubtle px-6 py-4">
          <div className="flex items-center gap-3">
            <h2 className="text-base font-semibold text-white">Email Job Details</h2>
            <StatusBadge status={email.status} />
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/5 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-6 text-xs">
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-borderSubtle bg-canvas/70 p-4">
            <div>
              <div className="text-zinc-500">From</div>
              <div className="mt-0.5 font-medium text-zinc-200">
                {email.senderName} &lt;{email.senderEmail}&gt;
              </div>
            </div>
            <div>
              <div className="text-zinc-500">To</div>
              <div className="mt-0.5 font-medium text-zinc-200">
                {email.recipientEmail}
              </div>
            </div>
            <div>
              <div className="text-zinc-500">Scheduled At</div>
              <div className="mt-0.5 text-zinc-300">
                {new Date(email.scheduledAt).toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-zinc-500">Sent At</div>
              <div className="mt-0.5 text-zinc-300">
                {email.sentAt ? new Date(email.sentAt).toLocaleString() : 'Pending'}
              </div>
            </div>
            <div>
              <div className="text-zinc-500">Delay / Hourly Limit</div>
              <div className="mt-0.5 text-zinc-300">
                {email.delayBetweenMs / 1000}s / {email.hourlyLimit} per hour
              </div>
            </div>
            <div>
              <div className="text-zinc-500">Idempotency Key</div>
              <div className="mt-0.5 truncate font-mono text-[11px] text-zinc-400">
                {email.idempotencyKey}
              </div>
            </div>
          </div>

          <div>
            <div className="mb-1 text-zinc-500">Subject</div>
            <div className="rounded-lg border border-borderSubtle bg-canvas px-3.5 py-2.5 text-sm font-medium text-white">
              {email.subject}
            </div>
          </div>

          <div>
            <div className="mb-1 text-zinc-500">Body</div>
            <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg border border-borderSubtle bg-canvas p-3.5 text-xs leading-relaxed text-zinc-200">
              {email.body}
            </div>
          </div>

          {email.errorMessage && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              {email.errorMessage}
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            {email.previewUrl ? (
              <a
                href={email.previewUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-emerald-500"
              >
                View Message in Ethereal
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ) : (
              <span className="text-zinc-500">
                Ethereal preview URL appears after delivery
              </span>
            )}

            <button
              onClick={onClose}
              className="rounded-lg border border-borderSubtle px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-white/5"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
