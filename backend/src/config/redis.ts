import IORedis from 'ioredis';
import { env } from './env';

export const redisConnectionOptions = {
  host: env.redisHost,
  port: env.redisPort,
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
};

// Shared Redis client for rate limiting, slot reservation, and health checks
export const redis = new IORedis(env.redisUrl, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
});

redis.on('error', (err) => {
  console.error('[Redis] Connection error:', err.message);
});

redis.on('connect', () => {
  console.log('[Redis] Connected to', `${env.redisHost}:${env.redisPort}`);
});
