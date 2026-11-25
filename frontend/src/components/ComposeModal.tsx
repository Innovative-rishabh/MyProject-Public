import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  FileSpreadsheet,
  Loader2,
  Send,
  Upload,
  X,
} from 'lucide-react';
import type { SenderAccount } from '../types/email';
import { parseCsvFile, scheduleEmailBatch } from '../lib/api';

interface ComposeModalProps {
  isOpen: boolean;
  onClose: () => void;
  senders: SenderAccount[];
  minDelayMs: number;
  defaultHourlyLimit: number;
  onScheduled: (count: number) => void;
}

function getDefaultLocalDateTime(): string {
  const now = new Date(Date.now() + 15_000);
  const offset = now.getTimezoneOffset();
  const local = new Date(now.getTime() - offset * 60_000);
  return local.toISOString().slice(0, 16);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

export const ComposeModal: React.FC<ComposeModalProps> = ({
  isOpen,
  onClose,
  senders,
  minDelayMs,
  defaultHourlyLimit,
  onScheduled,
}) => {
  const [senderId, setSenderId] = useState(senders[0]?.id || '');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [manualRecipients, setManualRecipients] = useState('');
  const [csvEmails, setCsvEmails] = useState<string[]>([]);
  const [csvFileName, setCsvFileName] = useState<string | null>(null);
  const [invalidEntries, setInvalidEntries] = useState<string[]>([]);
  const [startTime, setStartTime] = useState(getDefaultLocalDateTime);
  const [delaySeconds, setDelaySeconds] = useState(
    String(Math.max(1, Math.ceil(minDelayMs / 1000)))
  );
  const [hourlyLimit, setHourlyLimit] = useState(String(defaultHourlyLimit));
  const [parsingCsv, setParsingCsv] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeSenderId = senderId || senders[0]?.id || '';

  const allRecipients = useMemo(() => {
    const manual = manualRecipients
      .split(/[\s,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter((s) => EMAIL_RE.test(s));
    return Array.from(new Set([...csvEmails, ...manual]));
  }, [csvEmails, manualRecipients]);

  if (!isOpen) return null;

  const handleFileSelected = async (file: File) => {
    setError(null);
    setParsingCsv(true);
    try {
      const parsed = await parseCsvFile(file);
      setCsvEmails(parsed.emails);
      setCsvFileName(parsed.fileName);
      setInvalidEntries(parsed.invalidEntries);
      if (parsed.emails.length === 0) {
        setError('No valid email addresses found in the uploaded CSV.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse CSV');
    } finally {
      setParsingCsv(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!activeSenderId) {
      setError('Please select a sender account.');
      return;
    }
    if (!subject.trim()) {
      setError('Please enter an email subject.');
      return;
    }
    if (!body.trim()) {
      setError('Please enter an email body.');
      return;
    }
    if (allRecipients.length === 0) {
      setError('Upload a CSV or enter at least one valid recipient email.');
      return;
    }

    const parsedDate = new Date(startTime);
    if (Number.isNaN(parsedDate.getTime())) {
      setError('Please select a valid start time.');
      return;
    }

    const delayMs = Math.max(minDelayMs, Math.round(Number(delaySeconds || 0) * 1000));
    const limitNum = Math.max(1, Math.round(Number(hourlyLimit || defaultHourlyLimit)));

    setSubmitting(true);
    try {
      const clientRequestId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`;

      const result = await scheduleEmailBatch({
        senderId: activeSenderId,
        subject: subject.trim(),
        body: body.trim(),
        recipients: allRecipients,
        startTime: parsedDate.toISOString(),
        delayBetweenMs: delayMs,
        hourlyLimit: limitNum,
        clientRequestId,
      });

      onScheduled(result.scheduledCount);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule emails');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-borderSubtle bg-surface shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-borderSubtle px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              Compose Scheduled Campaign
            </h2>
            <p className="text-xs text-zinc-400">
              Jobs are persisted in PostgreSQL and queued via BullMQ delayed jobs
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/5 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-6">
          {error && (
            <div className="flex items-start gap-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Sender Selection */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              From (Sender Account)
            </label>
            <select
              value={activeSenderId}
              onChange={(e) => setSenderId(e.target.value)}
              className="w-full rounded-lg border border-borderSubtle bg-canvas px-3.5 py-2.5 text-sm text-zinc-100 outline-none transition focus:border-indigo-500"
            >
              {senders.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} &lt;{s.email}&gt; — {s.sentThisHour}/{s.defaultHourlyLimit} sent this hour
                </option>
              ))}
            </select>
          </div>

          {/* Subject */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              Subject
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Quick question about your outbound pipeline"
              className="w-full rounded-lg border border-borderSubtle bg-canvas px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-indigo-500"
            />
          </div>

          {/* Body */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              Email Body
            </label>
            <textarea
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Hi there,&#10;&#10;We noticed your team is scaling outbound outreach..."
              className="w-full rounded-lg border border-borderSubtle bg-canvas px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-indigo-500"
            />
          </div>

          {/* CSV Upload + Manual Recipients */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-zinc-300">
                Recipients ({allRecipients.length} valid emails ready)
              </label>
              {csvFileName && (
                <button
                  type="button"
                  onClick={() => {
                    setCsvEmails([]);
                    setCsvFileName(null);
                    setInvalidEntries([]);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  className="text-xs text-zinc-400 hover:text-rose-400"
                >
                  Clear CSV ({csvFileName})
                </button>
              )}
            </div>

            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) handleFileSelected(file);
              }}
              className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-zinc-700 bg-canvas/60 px-4 py-5 text-center transition hover:border-indigo-500/60 hover:bg-indigo-500/5"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileSelected(file);
                }}
              />
              {parsingCsv ? (
                <Loader2 className="h-6 w-6 animate-spin text-indigo-400" />
              ) : csvFileName ? (
                <FileSpreadsheet className="h-6 w-6 text-emerald-400" />
              ) : (
                <Upload className="h-6 w-6 text-zinc-400" />
              )}
              <div className="mt-2 text-xs font-medium text-zinc-200">
                {csvFileName
                  ? `Loaded ${csvEmails.length} emails from ${csvFileName}`
                  : 'Drop a CSV file here or click to upload'}
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                Supports headered CSVs (email column) or plain email lists
              </div>
            </div>

            {invalidEntries.length > 0 && (
              <div className="text-[11px] text-amber-400">
                Skipped {invalidEntries.length} invalid row(s):{' '}
                {invalidEntries.slice(0, 3).join(', ')}
                {invalidEntries.length > 3 ? '...' : ''}
              </div>
            )}

            <input
              type="text"
              value={manualRecipients}
              onChange={(e) => setManualRecipients(e.target.value)}
              placeholder="Or type/paste additional emails (comma or space separated)"
              className="w-full rounded-lg border border-borderSubtle bg-canvas px-3.5 py-2 text-xs text-zinc-200 placeholder-zinc-500 outline-none transition focus:border-indigo-500"
            />

            {allRecipients.length > 0 && (
              <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-borderSubtle bg-canvas/70 p-2.5">
                {allRecipients.slice(0, 30).map((email) => (
                  <span
                    key={email}
                    className="rounded-md bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300"
                  >
                    {email}
                  </span>
                ))}
                {allRecipients.length > 30 && (
                  <span className="px-2 py-0.5 text-[11px] text-zinc-400">
                    +{allRecipients.length - 30} more
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Scheduling & Rate Limit Controls */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Start Time
              </label>
              <input
                type="datetime-local"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full rounded-lg border border-borderSubtle bg-canvas px-3 py-2 text-xs text-zinc-100 outline-none transition focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Delay Between Emails (sec)
              </label>
              <input
                type="number"
                min={Math.ceil(minDelayMs / 1000)}
                value={delaySeconds}
                onChange={(e) => setDelaySeconds(e.target.value)}
                className="w-full rounded-lg border border-borderSubtle bg-canvas px-3 py-2 text-xs text-zinc-100 outline-none transition focus:border-indigo-500"
              />
              <span className="mt-1 block text-[10px] text-zinc-500">
                Min enforced: {minDelayMs / 1000}s
              </span>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Hourly Limit (per sender)
              </label>
              <input
                type="number"
                min={1}
                value={hourlyLimit}
                onChange={(e) => setHourlyLimit(e.target.value)}
                className="w-full rounded-lg border border-borderSubtle bg-canvas px-3 py-2 text-xs text-zinc-100 outline-none transition focus:border-indigo-500"
              />
              <span className="mt-1 block text-[10px] text-zinc-500">
                Excess auto-reschedules to next hour
              </span>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 border-t border-borderSubtle pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-borderSubtle px-4 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-xs font-medium text-white transition hover:bg-indigo-500 disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Scheduling...
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  Schedule {allRecipients.length || ''} Email
                  {allRecipients.length === 1 ? '' : 's'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
