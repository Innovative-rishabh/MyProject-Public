import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

// Load backend/.env first, then fallback to root .env
const backendEnvPath = path.resolve(process.cwd(), '.env');
const rootEnvPath = path.resolve(process.cwd(), '..', '.env');

if (fs.existsSync(backendEnvPath)) {
  dotenv.config({ path: backendEnvPath });
} else if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
} else {
  dotenv.config();
}

export interface SenderAccountConfig {
  id: string;
  name: string;
  email: string;
  host?: string;
  port?: number;
  user?: string;
  pass?: string;
}

function parseSenderAccounts(): SenderAccountConfig[] {
  const raw = process.env.SENDER_ACCOUNTS;
  if (!raw) {
    return [
      { id: 'sender-1', name: 'ReachInbox Growth', email: 'growth@reachinbox.dev' },
      { id: 'sender-2', name: 'ReachInbox Sales', email: 'sales@reachinbox.dev' },
    ];
  }

  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch (err) {
    console.warn('[Config] Failed to parse SENDER_ACCOUNTS JSON, using defaults:', err);
  }

  return [
    { id: 'sender-1', name: 'ReachInbox Growth', email: 'growth@reachinbox.dev' },
  ];
}

export const env = {
  port: Number(process.env.PORT || 4000),
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://reachinbox:reachinbox_pass@localhost:5432/reachinbox_scheduler?schema=public',
  redisHost: process.env.REDIS_HOST || 'localhost',
  redisPort: Number(process.env.REDIS_PORT || 6379),
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  workerConcurrency: Math.max(1, Number(process.env.WORKER_CONCURRENCY || 5)),
  minDelayBetweenEmailsMs: Math.max(0, Number(process.env.MIN_DELAY_BETWEEN_EMAILS_MS || 2000)),
  defaultHourlyLimit: Math.max(1, Number(process.env.DEFAULT_HOURLY_LIMIT || 50)),
  senderAccounts: parseSenderAccounts(),
};
