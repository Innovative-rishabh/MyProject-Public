import nodemailer, { Transporter } from 'nodemailer';
import { env, SenderAccountConfig } from '../config/env';
import { redis } from '../config/redis';

interface ResolvedCredentials {
  host: string;
  port: number;
  user: string;
  pass: string;
}

const transporterCache = new Map<string, Transporter>();
const credentialsCache = new Map<string, ResolvedCredentials>();

export function getConfiguredSenders(): SenderAccountConfig[] {
  return env.senderAccounts;
}

export function getSenderById(senderId: string): SenderAccountConfig | undefined {
  return env.senderAccounts.find((s) => s.id === senderId || s.email === senderId);
}

async function resolveSenderCredentials(sender: SenderAccountConfig): Promise<ResolvedCredentials> {
  if (sender.user && sender.pass) {
    return {
      host: sender.host || 'smtp.ethereal.email',
      port: sender.port || 587,
      user: sender.user,
      pass: sender.pass,
    };
  }

  const cached = credentialsCache.get(sender.id);
  if (cached) return cached;

  // Check Redis cache so Ethereal credentials persist across server restarts
  const redisKey = `ethereal:credentials:${sender.id}`;
  const storedRaw = await redis.get(redisKey);
  if (storedRaw) {
    try {
      const parsed = JSON.parse(storedRaw) as ResolvedCredentials;
      credentialsCache.set(sender.id, parsed);
      return parsed;
    } catch {
      // fall through and create fresh test account
    }
  }

  // Provision a real Ethereal SMTP test account via Nodemailer
  const testAccount = await nodemailer.createTestAccount();
  const creds: ResolvedCredentials = {
    host: testAccount.smtp.host,
    port: testAccount.smtp.port,
    user: testAccount.user,
    pass: testAccount.pass,
  };

  credentialsCache.set(sender.id, creds);
  await redis.set(redisKey, JSON.stringify(creds), 'EX', 60 * 60 * 24 * 7);
  console.log(`[Ethereal] Provisioned test SMTP account for ${sender.email}: ${creds.user}`);
  return creds;
}

async function getTransporter(sender: SenderAccountConfig): Promise<Transporter> {
  const existing = transporterCache.get(sender.id);
  if (existing) return existing;

  const creds = await resolveSenderCredentials(sender);
  const transporter = nodemailer.createTransport({
    host: creds.host,
    port: creds.port,
    secure: creds.port === 465,
    auth: {
      user: creds.user,
      pass: creds.pass,
    },
  });

  transporterCache.set(sender.id, transporter);
  return transporter;
}

export async function initializeEtherealAccounts(): Promise<void> {
  for (const sender of env.senderAccounts) {
    try {
      await resolveSenderCredentials(sender);
    } catch (err) {
      console.warn(`[Ethereal] Deferred provisioning for ${sender.email}:`, (err as Error).message);
    }
  }
}

export interface SendEmailResult {
  messageId: string;
  previewUrl: string | null;
}

export async function sendEmailViaEthereal(params: {
  senderId: string;
  senderName: string;
  senderEmail: string;
  recipientEmail: string;
  subject: string;
  body: string;
}): Promise<SendEmailResult> {
  const senderConfig = getSenderById(params.senderId) || {
    id: params.senderId,
    name: params.senderName,
    email: params.senderEmail,
  };

  const transporter = await getTransporter(senderConfig);

  const info = await transporter.sendMail({
    from: `"${params.senderName}" <${params.senderEmail}>`,
    to: params.recipientEmail,
    subject: params.subject,
    text: params.body,
    html: params.body.includes('<') ? params.body : params.body.replace(/\n/g, '<br/>'),
  });

  const preview = nodemailer.getTestMessageUrl(info);
  return {
    messageId: info.messageId,
    previewUrl: typeof preview === 'string' ? preview : null,
  };
}
