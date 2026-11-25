import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock3,
  ExternalLink,
  ShieldAlert,
} from 'lucide-react';
import {
  BULL_BOARD_URL,
  cancelEmailJob,
  fetchEmails,
  fetchHealth,
  fetchSenders,
} from './lib/api';
import type { EmailJob, HealthResponse, SenderAccount } from './types/email';
import { Sidebar, type ActiveTab } from './components/Sidebar';
import { Header } from './components/Header';
import { EmailTable } from './components/EmailTable';
import { ComposeModal } from './components/ComposeModal';
import { EmailDetailModal } from './components/EmailDetailModal';

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('scheduled');
  const [search, setSearch] = useState('');
  const [selectedSender, setSelectedSender] = useState('');
  const [emails, setEmails] = useState<EmailJob[]>([]);
  const [scheduledCount, setScheduledCount] = useState(0);
  const [sentCount, setSentCount] = useState(0);
  const [rateLimitedCount, setRateLimitedCount] = useState(0);
  const [failedCount, setFailedCount] = useState(0);
  const [senders, setSenders] = useState<SenderAccount[]>([]);
  const [minDelayMs, setMinDelayMs] = useState(2000);
  const [defaultHourlyLimit, setDefaultHourlyLimit] = useState(50);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [selectedEmail, setSelectedEmail] = useState<EmailJob | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setRefreshing(true);
      try {
        const listTab = activeTab === 'sent' ? 'sent' : 'scheduled';
        const [emailsRes, sendersRes, healthRes] = await Promise.all([
          fetchEmails({
            tab: listTab,
            search: search.trim() || undefined,
            sender: selectedSender || undefined,
            limit: 50,
          }),
          fetchSenders(),
          fetchHealth(),
        ]);

        setEmails(emailsRes.emails);
        setScheduledCount(emailsRes.summary.scheduledTabCount);
        setSentCount(emailsRes.summary.sentTabCount);
        setRateLimitedCount(emailsRes.summary.statusCounts.RATE_LIMITED || 0);
        setFailedCount(emailsRes.summary.statusCounts.FAILED || 0);
        setSenders(sendersRes.senders);
        setMinDelayMs(sendersRes.config.minDelayBetweenEmailsMs);
        setDefaultHourlyLimit(sendersRes.config.defaultHourlyLimit);
        setHealth(healthRes);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to connect to backend API');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [activeTab, search, selectedSender]
  );

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  // Poll every 4 seconds so scheduled jobs visibly transition to sent in real time
  useEffect(() => {
    const timer = setInterval(() => {
      loadData(true);
    }, 4000);
    return () => clearInterval(timer);
  }, [loadData]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const handleCancel = async (id: string) => {
    setCancellingId(id);
    try {
      await cancelEmailJob(id);
      setToast('Scheduled email cancelled and removed from queue.');
      await loadData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel email');
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="flex h-screen overflow-hidden bg-canvas text-zinc-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        scheduledCount={scheduledCount}
        sentCount={sentCount}
        senders={senders}
        health={health}
        onCompose={() => setComposeOpen(true)}
      />

      <div className="flex flex-1 flex-col overflow-hidden">
        <Header
          activeTab={activeTab}
          search={search}
          onSearchChange={setSearch}
          selectedSender={selectedSender}
          onSenderFilterChange={setSelectedSender}
          senders={senders}
          onRefresh={() => loadData(false)}
          isRefreshing={refreshing}
          onCompose={() => setComposeOpen(true)}
        />

        <main className="flex-1 overflow-y-auto p-6">
          {toast && (
            <div className="mb-5 flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-200">
              <span>{toast}</span>
              <button
                onClick={() => setToast(null)}
                className="text-emerald-300 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Metric Cards */}
          <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-borderSubtle bg-surface p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Queued / Scheduled</span>
                <CalendarClock className="h-4 w-4 text-indigo-400" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-white">
                {scheduledCount}
              </div>
            </div>

            <div className="rounded-xl border border-borderSubtle bg-surface p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Delivered (Ethereal)</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-white">
                {sentCount}
              </div>
            </div>

            <div className="rounded-xl border border-borderSubtle bg-surface p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Rate-Limit Rescheduled</span>
                <Clock3 className="h-4 w-4 text-amber-400" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-white">
                {rateLimitedCount}
              </div>
            </div>

            <div className="rounded-xl border border-borderSubtle bg-surface p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Failed</span>
                {failedCount > 0 ? (
                  <AlertTriangle className="h-4 w-4 text-rose-400" />
                ) : (
                  <ShieldAlert className="h-4 w-4 text-zinc-500" />
                )}
              </div>
              <div className="mt-2 text-2xl font-semibold text-white">
                {failedCount}
              </div>
            </div>
          </div>

          {activeTab === 'queue' ? (
            <div className="flex h-[calc(100%-140px)] min-h-[520px] flex-col overflow-hidden rounded-xl border border-borderSubtle bg-surface">
              <div className="flex items-center justify-between border-b border-borderSubtle px-4 py-3 text-xs">
                <span className="text-zinc-300">
                  Embedded Bull Board Dashboard ({BULL_BOARD_URL})
                </span>
                <a
                  href={BULL_BOARD_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-indigo-400 hover:text-indigo-300"
                >
                  Open Fullscreen
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              <iframe
                src={BULL_BOARD_URL}
                title="Bull Board Queue Monitor"
                className="h-full w-full flex-1 bg-white"
              />
            </div>
          ) : (
            <EmailTable
              tab={activeTab}
              emails={emails}
              loading={loading}
              error={error}
              onRetry={() => loadData(false)}
              onSelectEmail={setSelectedEmail}
              onCancelEmail={handleCancel}
              onCompose={() => setComposeOpen(true)}
              cancellingId={cancellingId}
            />
          )}
        </main>
      </div>

      <ComposeModal
        isOpen={composeOpen}
        onClose={() => setComposeOpen(false)}
        senders={senders}
        minDelayMs={minDelayMs}
        defaultHourlyLimit={defaultHourlyLimit}
        onScheduled={(count) => {
          setToast(
            `Scheduled ${count} email${count === 1 ? '' : 's'} into BullMQ delayed queue.`
          );
          setActiveTab('scheduled');
          loadData(false);
        }}
      />

      <EmailDetailModal
        email={selectedEmail}
        onClose={() => setSelectedEmail(null)}
      />
    </div>
  );
}

export default App;
