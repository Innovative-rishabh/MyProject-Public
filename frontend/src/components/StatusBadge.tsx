import React from 'react';
import type { EmailStatus } from '../types/email';

const STATUS_STYLES: Record<
  EmailStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  SCHEDULED: {
    label: 'Scheduled',
    badgeClass: 'bg-indigo-500/10 text-indigo-300 border-indigo-500/25',
    dotClass: 'bg-indigo-400',
  },
  PROCESSING: {
    label: 'Sending',
    badgeClass: 'bg-sky-500/10 text-sky-300 border-sky-500/25',
    dotClass: 'bg-sky-400 animate-pulse',
  },
  RATE_LIMITED: {
    label: 'Rate Limited',
    badgeClass: 'bg-amber-500/10 text-amber-300 border-amber-500/25',
    dotClass: 'bg-amber-400',
  },
  SENT: {
    label: 'Sent',
    badgeClass: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25',
    dotClass: 'bg-emerald-400',
  },
  FAILED: {
    label: 'Failed',
    badgeClass: 'bg-rose-500/10 text-rose-300 border-rose-500/25',
    dotClass: 'bg-rose-400',
  },
  CANCELLED: {
    label: 'Cancelled',
    badgeClass: 'bg-zinc-500/10 text-zinc-400 border-zinc-500/25',
    dotClass: 'bg-zinc-500',
  },
};

export const StatusBadge: React.FC<{ status: EmailStatus }> = ({ status }) => {
  const cfg = STATUS_STYLES[status] || STATUS_STYLES.SCHEDULED;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${cfg.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dotClass}`} />
      {cfg.label}
    </span>
  );
};
