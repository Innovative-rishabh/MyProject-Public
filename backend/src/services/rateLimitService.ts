import { redis } from '../config/redis';

/**
 * Formats a UTC hour window string like "2026-11-25-08"
 */
export function getHourWindow(timestampMs = Date.now()): string {
  const d = new Date(timestampMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}-${hh}`;
}

export function getHourlyRateLimitKey(senderEmail: string, timestampMs = Date.now()): string {
  return `ratelimit:hourly:${senderEmail.toLowerCase()}:${getHourWindow(timestampMs)}`;
}

export function getNextHourStartMs(timestampMs = Date.now()): number {
  return (Math.floor(timestampMs / 3_600_000) + 1) * 3_600_000;
}

const CONSUME_HOURLY_LUA = `
  local key = KEYS[1]
  local limit = tonumber(ARGV[1])
  local ttlSeconds = tonumber(ARGV[2])
  local current = tonumber(redis.call('GET', key) or '0')
  if current >= limit then
    return {0, current}
  end
  local updated = redis.call('INCR', key)
  if updated == 1 then
    redis.call('EXPIRE', key, ttlSeconds)
  end
  return {1, updated}
`;

export async function consumeHourlyQuota(
  senderEmail: string,
  hourlyLimit: number
): Promise<{ allowed: boolean; currentCount: number; nextWindowStartMs: number }> {
  const now = Date.now();
  const key = getHourlyRateLimitKey(senderEmail, now);
  const result = (await redis.eval(CONSUME_HOURLY_LUA, 1, key, hourlyLimit, 3700)) as [number, number];

  return {
    allowed: result[0] === 1,
    currentCount: Number(result[1]),
    nextWindowStartMs: getNextHourStartMs(now),
  };
}

/**
 * Computes a staggered timestamp in the next hour window so rate-limited jobs
 * do not all fire simultaneously at minute 00:00.
 */
export async function computeRescheduledTimestampForNextHour(
  senderEmail: string,
  delayBetweenMs: number
): Promise<number> {
  const now = Date.now();
  const nextHourStart = getNextHourStartMs(now);
  const nextWindow = getHourWindow(nextHourStart);
  const offsetKey = `ratelimit:reschedule_seq:${senderEmail.toLowerCase()}:${nextWindow}`;
  const seq = await redis.incr(offsetKey);
  if (seq === 1) {
    await redis.expire(offsetKey, 7200);
  }
  const spacing = Math.max(delayBetweenMs, 1000);
  return nextHourStart + (seq - 1) * spacing + 500;
}

const RESERVE_SEND_SLOT_LUA = `
  local key = KEYS[1]
  local now = tonumber(ARGV[1])
  local minDelay = tonumber(ARGV[2])
  if minDelay <= 0 then
    return {1, now}
  end
  local nextSlot = tonumber(redis.call('GET', key) or '0')
  if nextSlot > now then
    return {0, nextSlot}
  end
  local newNextSlot = now + minDelay
  local ttlMs = math.max(minDelay * 2, 60000)
  redis.call('SET', key, tostring(newNextSlot), 'PX', ttlMs)
  return {1, newNextSlot}
`;

/**
 * Enforces minimum delay between emails per sender across concurrent workers.
 * If another email for this sender was sent too recently, returns allowed=false
 * along with the exact timestamp when the next send is permitted.
 */
export async function reserveSenderDelaySlot(
  senderEmail: string,
  minDelayMs: number
): Promise<{ allowed: boolean; waitUntilMs: number }> {
  if (minDelayMs <= 0) {
    return { allowed: true, waitUntilMs: Date.now() };
  }
  const now = Date.now();
  const key = `sender:next_slot:${senderEmail.toLowerCase()}`;
  const result = (await redis.eval(RESERVE_SEND_SLOT_LUA, 1, key, now, minDelayMs)) as [
    number,
    number,
  ];

  return {
    allowed: result[0] === 1,
    waitUntilMs: Number(result[1]),
  };
}

export async function getSenderHourlyUsage(senderEmail: string): Promise<number> {
  const key = getHourlyRateLimitKey(senderEmail);
  const val = await redis.get(key);
  return val ? Number(val) : 0;
}
