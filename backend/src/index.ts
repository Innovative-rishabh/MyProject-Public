import express from 'express';
import cors from 'cors';
import { env } from './config/env';
import { prisma } from './config/database';
import { redis } from './config/redis';
import { initializeEtherealAccounts } from './services/emailAccountService';
import {
  emailQueue,
  reconcilePendingJobsOnStartup,
  setupBullBoard,
} from './queue/emailQueue';
import { startEmailWorker } from './queue/emailWorker';
import { emailRouter } from './routes/emailRoutes';
import { senderRouter } from './routes/senderRoutes';

async function bootstrap() {
  const app = express();

  app.use(
    cors({
      origin: [env.frontendUrl, 'http://localhost:5173', 'http://127.0.0.1:5173'],
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));

  // Health Check
  app.get('/api/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      const pong = await redis.ping();
      const queueCounts = await emailQueue.getJobCounts(
        'waiting',
        'delayed',
        'active',
        'completed',
        'failed'
      );

      res.json({
        status: 'ok',
        postgres: 'connected',
        redis: pong === 'PONG' ? 'connected' : pong,
        queue: queueCounts,
        workerConcurrency: env.workerConcurrency,
        minDelayBetweenEmailsMs: env.minDelayBetweenEmailsMs,
        defaultHourlyLimit: env.defaultHourlyLimit,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      res.status(503).json({
        status: 'error',
        error: err instanceof Error ? err.message : 'Health check failed',
      });
    }
  });

  // API Routes
  app.use('/api/emails', emailRouter);
  app.use('/api/senders', senderRouter);

  // Bull Board Queue Monitor
  const bullBoardAdapter = setupBullBoard('/admin/queues');
  app.use('/admin/queues', bullBoardAdapter.getRouter());

  // Connect DB & pre-provision Ethereal SMTP test accounts
  await prisma.$connect();
  console.log('[Database] Connected to PostgreSQL via Prisma');

  await initializeEtherealAccounts();
  await reconcilePendingJobsOnStartup();

  const worker = startEmailWorker();

  const server = app.listen(env.port, () => {
    console.log(`[Server] ReachInbox Scheduler API running at http://localhost:${env.port}`);
    console.log(`[BullBoard] Queue dashboard available at http://localhost:${env.port}/admin/queues`);
  });

  const shutdown = async (signal: string) => {
    console.log(`\n[Server] Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await worker.close();
      await emailQueue.close();
      await prisma.$disconnect();
      await redis.quit();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[Bootstrap] Fatal startup error:', err);
  process.exit(1);
});
