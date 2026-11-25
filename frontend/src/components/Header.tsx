import React from 'react';
import { Plus, RefreshCw, Search } from 'lucide-react';
import type { SenderAccount } from '../types/email';
import type { ActiveTab } from './Sidebar';

interface HeaderProps {
  activeTab: ActiveTab;
  search: string;
  onSearchChange: (value: string) => void;
  selectedSender: string;
  onSenderFilterChange: (email: string) => void;
  senders: SenderAccount[];
  onRefresh: () => void;
  isRefreshing: boolean;
  onCompose: () => void;
}

const TAB_TITLES: Record<ActiveTab, { title: string; subtitle: string }> = {
  scheduled: {
    title: 'Scheduled Emails',
    subtitle: 'Delayed BullMQ jobs queued for Ethereal SMTP delivery',
  },
  sent: {
    title: 'Sent Emails',
    subtitle: 'Delivered messages with Ethereal SMTP inspection links',
  },
  queue: {
    title: 'Bull Board Queue Monitor',
    subtitle: 'Live Redis-backed BullMQ job queue inspection',
  },
};

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  search,
  onSearchChange,
  selectedSender,
  onSenderFilterChange,
  senders,
  onRefresh,
  isRefreshing,
  onCompose,
}) => {
  const meta = TAB_TITLES[activeTab];

  return (
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-borderSubtle bg-surface/60 px-6 py-4 backdrop-blur">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-white">
          {meta.title}
        </h1>
        <p className="text-xs text-zinc-400">{meta.subtitle}</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {activeTab !== 'queue' && (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search recipient, subject..."
                className="h-9 w-60 rounded-lg border border-borderSubtle bg-canvas pl-9 pr-3 text-sm text-zinc-200 placeholder-zinc-500 outline-none transition focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/40"
              />
            </div>

            <select
              value={selectedSender}
              onChange={(e) => onSenderFilterChange(e.target.value)}
              className="h-9 rounded-lg border border-borderSubtle bg-canvas px-3 text-sm text-zinc-200 outline-none transition focus:border-indigo-500"
            >
              <option value="">All Senders</option>
              {senders.map((s) => (
                <option key={s.id} value={s.email}>
                  {s.name} ({s.email})
                </option>
              ))}
            </select>
          </>
        )}

        <button
          onClick={onRefresh}
          disabled={isRefreshing}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-borderSubtle bg-canvas px-3 text-sm text-zinc-300 transition hover:border-zinc-600 hover:text-white disabled:opacity-50"
          title="Refresh data"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          Refresh
        </button>

        <button
          onClick={onCompose}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-sm font-medium text-white transition hover:bg-indigo-500"
        >
          <Plus className="h-4 w-4" />
          Compose
        </button>
      </div>
    </header>
  );
};
