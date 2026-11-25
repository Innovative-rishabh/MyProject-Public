import React from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Activity,
  ExternalLink,
  Mail,
  Send,
  Zap,
} from 'lucide-react';
import type { HealthResponse, SenderAccount } from '../types/email';
import { BULL_BOARD_URL } from '../lib/api';

export type ActiveTab = 'scheduled' | 'sent' | 'queue';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  scheduledCount: number;
  sentCount: number;
  senders: SenderAccount[];
  health: HealthResponse | null;
  onCompose: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  scheduledCount,
  sentCount,
  senders,
  health,
  onCompose,
}) => {
  const navItems: {
    id: ActiveTab;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }[] = [
    {
      id: 'scheduled',
      label: 'Scheduled Emails',
      icon: <CalendarClock className="h-4 w-4" />,
      count: scheduledCount,
    },
    {
      id: 'sent',
      label: 'Sent Emails',
      icon: <CheckCircle2 className="h-4 w-4" />,
      count: sentCount,
    },
    {
      id: 'queue',
      label: 'Queue Monitor',
      icon: <Activity className="h-4 w-4" />,
    },
  ];

  return (
    <aside className="flex w-72 shrink-0 flex-col border-r border-borderSubtle bg-surface">
      {/* Brand */}
      <div className="flex h-16 items-center gap-3 border-b border-borderSubtle px-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/20">
          <Mail className="h-4 w-4 text-white" />
        </div>
        <div>
          <div className="text-sm font-semibold tracking-tight text-white">
            ReachInbox
          </div>
          <div className="text-[11px] text-zinc-400">Email Job Scheduler</div>
        </div>
      </div>

      {/* Primary CTA */}
      <div className="p-4">
        <button
          onClick={onCompose}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-indigo-500/25 transition hover:bg-indigo-500 active:scale-[0.99]"
        >
          <Send className="h-4 w-4" />
          Compose Email
        </button>
      </div>

      {/* Navigation */}
      <nav className="space-y-1 px-3">
        <div className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
          Outbox
        </div>
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition ${
                active
                  ? 'bg-indigo-500/15 text-indigo-300 ring-1 ring-inset ring-indigo-500/30'
                  : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
              }`}
            >
              <span className="flex items-center gap-2.5">
                {item.icon}
                {item.label}
              </span>
              {typeof item.count === 'number' && (
                <span
                  className={`rounded-full px-2 py-0.5 text-xs ${
                    active
                      ? 'bg-indigo-500/25 text-indigo-200'
                      : 'bg-zinc-800 text-zinc-400'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}

        <a
          href={BULL_BOARD_URL}
          target="_blank"
          rel="noreferrer"
          className="mt-1 flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-zinc-400 transition hover:bg-white/5 hover:text-zinc-200"
        >
          <span className="flex items-center gap-2.5">
            <Zap className="h-4 w-4 text-amber-400" />
            Open Bull Board
          </span>
          <ExternalLink className="h-3.5 w-3.5 text-zinc-500" />
        </a>
      </nav>

      {/* Sender Hourly Quotas */}
      <div className="mt-6 flex-1 overflow-y-auto px-4 pb-4">
        <div className="mb-2.5 flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-zinc-500">
          <span>Sender Quotas (1h)</span>
          <span>{senders.length} active</span>
        </div>
        <div className="space-y-2.5">
          {senders.map((sender) => {
            const pct = Math.min(
              100,
              Math.round((sender.sentThisHour / Math.max(1, sender.defaultHourlyLimit)) * 100)
            );
            return (
              <div
                key={sender.id}
                className="rounded-lg border border-borderSubtle bg-canvas/70 p-2.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="truncate font-medium text-zinc-200">
                    {sender.name}
                  </span>
                  <span className="text-[11px] text-zinc-400">
                    {sender.sentThisHour}/{sender.defaultHourlyLimit}
                  </span>
                </div>
                <div className="mt-0.5 truncate text-[11px] text-zinc-500">
                  {sender.email}
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      pct >= 90
                        ? 'bg-amber-500'
                        : 'bg-gradient-to-r from-indigo-500 to-emerald-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Infrastructure Health Footer */}
      <div className="border-t border-borderSubtle p-4 text-xs">
        <div className="flex items-center justify-between text-zinc-400">
          <span className="flex items-center gap-1.5">
            <span
              className={`h-2 w-2 rounded-full ${
                health?.status === 'ok' ? 'bg-emerald-400' : 'bg-rose-400'
              }`}
            />
            {health?.status === 'ok' ? 'Worker & DB Online' : 'Connecting...'}
          </span>
          {health && (
            <span className="text-[11px] text-zinc-500">
              Conc: {health.workerConcurrency}
            </span>
          )}
        </div>
        {health && (
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-zinc-500">
            <span>Delayed: {health.queue?.delayed ?? 0}</span>
            <span>Active: {health.queue?.active ?? 0}</span>
            <span>Waiting: {health.queue?.waiting ?? 0}</span>
          </div>
        )}
      </div>
    </aside>
  );
};
