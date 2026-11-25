import { Router } from 'express';
import { getConfiguredSenders } from '../services/emailAccountService';
import { getSenderHourlyUsage } from '../services/rateLimitService';
import { env } from '../config/env';

export const senderRouter = Router();

senderRouter.get('/', async (_req, res) => {
  try {
    const senders = getConfiguredSenders();
    const enriched = await Promise.all(
      senders.map(async (sender) => {
        const sentThisHour = await getSenderHourlyUsage(sender.email);
        return {
          id: sender.id,
          name: sender.name,
          email: sender.email,
          sentThisHour,
          defaultHourlyLimit: env.defaultHourlyLimit,
          minDelayMs: env.minDelayBetweenEmailsMs,
        };
      })
    );

    res.json({
      senders: enriched,
      config: {
        workerConcurrency: env.workerConcurrency,
        minDelayBetweenEmailsMs: env.minDelayBetweenEmailsMs,
        defaultHourlyLimit: env.defaultHourlyLimit,
      },
    });
  } catch (err) {
    console.error('[GET /api/senders] Error:', err);
    res.status(500).json({ error: 'Failed to load sender accounts' });
  }
});
