import { Queue } from 'bullmq';
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { redisConnectionOptions } from '../config/redis';
import { prisma } from '../config/database';

export const EMAIL_QUEUE_NAME = 'email-send-queue';

export interface EmailBullJobData {
  emailJobId: string;
  idempotencyKey: string;
}

export const emailQueue = new Queue<EmailBullJobData>(EMAIL_QUEUE_NAME, {
  connection: redisConnectionOptions,
  defaultJobOptions: {
    attempts: 5,
    backoff: {
      type: 'exponential',
      delay: 5000,
    },
    removeOnComplete: {
      age: 60 * 60 * 24, // keep completed jobs 24h in Bull Board
      count: 1000,
    },
    removeOnFail: {
      age: 60 * 60 * 24 * 7,
    },
  },
});

export function setupBullBoard(basePath = '/admin/queues') {
  const serverAdapter = new ExpressAdapter();
  serverAdapter.setBasePath(basePath);

  createBullBoard({
    queues: [new BullMQAdapter(emailQueue)],
    serverAdapter,
  });

  return serverAdapter;
}

export async function enqueueEmailJob(params: {
  id: string;
  idempotencyKey: string;
  scheduledAt: Date;
}): Promise<string> {
  const delay = Math.max(0, params.scheduledAt.getTime() - Date.now());

  const job = await emailQueue.add(
    'send-email',
    {
      emailJobId: params.id,
      idempotencyKey: params.idempotencyKey,
    },
    {
      jobId: params.idempotencyKey,
      delay,
    }
  );

  return String(job.id ?? params.idempotencyKey);
}

export async function removeEmailFromQueue(bullJobIdOrKey: string): Promise<void> {
  try {
    const job = await emailQueue.getJob(bullJobIdOrKey);
    if (job) {
      await job.remove();
    }
  } catch (err) {
    console.warn('[Queue] Could not remove job from BullMQ:', (err as Error).message);
  }
}

/**
 * Ensures any pending DB jobs survive server/Redis restarts by reconciling
 * PostgreSQL pending rows against BullMQ jobs on startup.
 */
export async function reconcilePendingJobsOnStartup(): Promise<void> {
  try {
    // Recover jobs stuck in PROCESSING from an abrupt shutdown
    const stuckProcessing = await prisma.emailJob.findMany({
      where: { status: 'PROCESSING' },
    });

    for (const job of stuckProcessing) {
      if (job.etherealMessageId) {
        await prisma.emailJob.update({
          where: { id: job.id },
          data: { status: 'SENT', sentAt: job.sentAt ?? new Date() },
        });
      } else {
        await prisma.emailJob.update({
          where: { id: job.id },
          data: { status: 'SCHEDULED' },
        });
      }
    }

    const pendingJobs = await prisma.emailJob.findMany({
      where: {
        status: { in: ['SCHEDULED', 'RATE_LIMITED'] },
      },
      orderBy: { scheduledAt: 'asc' },
    });

    let reEnqueued = 0;
    for (const record of pendingJobs) {
      const existing = await emailQueue.getJob(record.idempotencyKey);
      if (!existing) {
        await enqueueEmailJob({
          id: record.id,
          idempotencyKey: record.idempotencyKey,
          scheduledAt: record.scheduledAt,
        });
        reEnqueued++;
      }
    }

    if (pendingJobs.length > 0) {
      console.log(
        `[Queue] Startup reconciliation complete: ${pendingJobs.length} pending in DB, ${reEnqueued} re-enqueued.`
      );
    }
  } catch (err) {
    console.error('[Queue] Failed startup reconciliation:', err);
  }
}
