import { Worker, Job, DelayedError } from 'bullmq';
import { env } from '../config/env';
import { redisConnectionOptions } from '../config/redis';
import { prisma } from '../config/database';
import { EMAIL_QUEUE_NAME, EmailBullJobData } from './emailQueue';
import { sendEmailViaEthereal } from '../services/emailAccountService';
import {
  consumeHourlyQuota,
  computeRescheduledTimestampForNextHour,
  reserveSenderDelaySlot,
} from '../services/rateLimitService';

export function startEmailWorker(): Worker<EmailBullJobData> {
  const worker = new Worker<EmailBullJobData>(
    EMAIL_QUEUE_NAME,
    async (job: Job<EmailBullJobData>, token?: string) => {
      const { emailJobId } = job.data;
      const record = await prisma.emailJob.findUnique({ where: { id: emailJobId } });

      if (!record) {
        console.warn(`[Worker] EmailJob ${emailJobId} not found in DB, skipping.`);
        return { skipped: true, reason: 'not_found' };
      }

      // Idempotency guard: never send cancelled or already-sent emails twice
      if (record.status === 'CANCELLED') {
        return { skipped: true, reason: 'cancelled' };
      }
      if (record.status === 'SENT' || record.etherealMessageId) {
        return { skipped: true, reason: 'already_sent', messageId: record.etherealMessageId };
      }

      const effectiveMinDelayMs = Math.max(env.minDelayBetweenEmailsMs, record.delayBetweenMs);
      const effectiveHourlyLimit = record.hourlyLimit || env.defaultHourlyLimit;

      // 1. Enforce minimum delay between email sends per sender across concurrent workers
      const delaySlot = await reserveSenderDelaySlot(record.senderEmail, effectiveMinDelayMs);
      if (!delaySlot.allowed) {
        await prisma.emailJob.update({
          where: { id: record.id },
          data: {
            scheduledAt: new Date(delaySlot.waitUntilMs),
          },
        });
        await job.moveToDelayed(delaySlot.waitUntilMs, token);
        throw new DelayedError();
      }

      // 2. Enforce Redis-backed per-sender hourly rate limit
      const quota = await consumeHourlyQuota(record.senderEmail, effectiveHourlyLimit);
      if (!quota.allowed) {
        const nextTimestamp = await computeRescheduledTimestampForNextHour(
          record.senderEmail,
          effectiveMinDelayMs
        );

        await prisma.emailJob.update({
          where: { id: record.id },
          data: {
            status: 'RATE_LIMITED',
            scheduledAt: new Date(nextTimestamp),
            rescheduledCount: { increment: 1 },
            errorMessage: `Hourly limit (${effectiveHourlyLimit}/hr) reached for ${record.senderEmail}. Rescheduled to ${new Date(nextTimestamp).toISOString()}.`,
          },
        });

        console.warn(
          `[RateLimit] ${record.senderEmail} hit hourly limit (${effectiveHourlyLimit}). Rescheduling job ${record.id} to ${new Date(nextTimestamp).toISOString()}`
        );

        await job.moveToDelayed(nextTimestamp, token);
        throw new DelayedError();
      }

      // 3. Atomic conditional DB claim for strict idempotency
      const claimed = await prisma.emailJob.updateMany({
        where: {
          id: record.id,
          status: { in: ['SCHEDULED', 'RATE_LIMITED', 'FAILED'] },
          etherealMessageId: null,
        },
        data: {
          status: 'PROCESSING',
          attempts: { increment: 1 },
        },
      });

      if (claimed.count === 0) {
        return { skipped: true, reason: 'already_claimed_or_sent' };
      }

      // 4. Send via Ethereal SMTP
      try {
        const result = await sendEmailViaEthereal({
          senderId: record.senderId,
          senderName: record.senderName,
          senderEmail: record.senderEmail,
          recipientEmail: record.recipientEmail,
          subject: record.subject,
          body: record.body,
        });

        await prisma.emailJob.update({
          where: { id: record.id },
          data: {
            status: 'SENT',
            sentAt: new Date(),
            etherealMessageId: result.messageId,
            previewUrl: result.previewUrl,
            errorMessage: null,
          },
        });

        console.log(
          `[Worker] Sent email ${record.id} -> ${record.recipientEmail} (Ethereal: ${result.previewUrl || result.messageId})`
        );

        return {
          sent: true,
          messageId: result.messageId,
          previewUrl: result.previewUrl,
        };
      } catch (err) {
        if (err instanceof DelayedError) {
          throw err;
        }
        const message = err instanceof Error ? err.message : 'Unknown SMTP error';
        await prisma.emailJob.update({
          where: { id: record.id },
          data: {
            status: 'FAILED',
            errorMessage: message,
          },
        });
        throw err;
      }
    },
    {
      connection: redisConnectionOptions,
      concurrency: env.workerConcurrency,
    }
  );

  worker.on('failed', (job, err) => {
    if (err instanceof DelayedError) return;
    console.error(`[Worker] Job ${job?.id} failed:`, err.message);
  });

  worker.on('error', (err) => {
    console.error('[Worker] Error:', err.message);
  });

  console.log(`[Worker] Started BullMQ worker with concurrency=${env.workerConcurrency}`);
  return worker;
}
