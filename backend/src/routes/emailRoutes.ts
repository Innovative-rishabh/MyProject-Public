import { Router } from 'express';
import multer from 'multer';
import crypto from 'crypto';
import { z } from 'zod';
import { Prisma, EmailStatus } from '@prisma/client';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { getSenderById } from '../services/emailAccountService';
import { extractEmailsFromCsvBuffer, extractEmailsFromText } from '../services/csvService';
import { enqueueEmailJob, removeEmailFromQueue } from '../queue/emailQueue';

export const emailRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const scheduleEmailSchema = z.object({
  senderId: z.string().min(1, 'Sender account is required'),
  subject: z.string().trim().min(1, 'Subject is required').max(300),
  body: z.string().trim().min(1, 'Email body is required'),
  recipients: z.array(z.string().email()).min(1, 'At least one valid recipient email is required'),
  startTime: z.string().min(1, 'Start time is required'),
  delayBetweenMs: z.number().int().min(0).max(3_600_000).optional(),
  hourlyLimit: z.number().int().min(1).max(100_000).optional(),
  clientRequestId: z.string().optional(),
});

/**
 * POST /api/emails/parse-csv
 * Parses an uploaded CSV/TXT file and extracts deduplicated valid email addresses.
 */
emailRouter.post('/parse-csv', upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No CSV file uploaded' });
      return;
    }

    const result = extractEmailsFromCsvBuffer(req.file.buffer);
    res.json({
      fileName: req.file.originalname,
      emails: result.emails,
      invalidEntries: result.invalidEntries,
      totalRows: result.totalRows,
    });
  } catch (err) {
    console.error('[POST /api/emails/parse-csv] Error:', err);
    res.status(400).json({ error: 'Failed to parse CSV file' });
  }
});

/**
 * POST /api/emails/schedule
 * Creates PostgreSQL EmailBatch + EmailJob records and schedules BullMQ delayed jobs.
 */
emailRouter.post('/schedule', async (req, res) => {
  try {
    // Allow recipients as either string[] or raw comma/newline string
    const rawBody = { ...req.body };
    if (typeof rawBody.recipients === 'string') {
      rawBody.recipients = extractEmailsFromText(rawBody.recipients).emails;
    }
    if (rawBody.delayBetweenMs !== undefined) {
      rawBody.delayBetweenMs = Number(rawBody.delayBetweenMs);
    }
    if (rawBody.hourlyLimit !== undefined) {
      rawBody.hourlyLimit = Number(rawBody.hourlyLimit);
    }

    const parsed = scheduleEmailSchema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Validation failed',
        issues: parsed.error.issues,
      });
      return;
    }

    const data = parsed.data;
    const sender = getSenderById(data.senderId);
    if (!sender) {
      res.status(400).json({ error: `Unknown sender account: ${data.senderId}` });
      return;
    }

    const startDate = new Date(data.startTime);
    if (Number.isNaN(startDate.getTime())) {
      res.status(400).json({ error: 'Invalid startTime format' });
      return;
    }

    // Deduplicate recipients preserving order
    const uniqueRecipients = Array.from(new Set(data.recipients.map((e) => e.trim().toLowerCase())));
    const effectiveDelayMs = Math.max(
      env.minDelayBetweenEmailsMs,
      data.delayBetweenMs ?? env.minDelayBetweenEmailsMs
    );
    const effectiveHourlyLimit = data.hourlyLimit ?? env.defaultHourlyLimit;

    const batch = await prisma.emailBatch.create({
      data: {
        subject: data.subject,
        body: data.body,
        senderId: sender.id,
        senderEmail: sender.email,
        senderName: sender.name,
        startTime: startDate,
        delayBetweenMs: effectiveDelayMs,
        hourlyLimit: effectiveHourlyLimit,
        totalRecipients: uniqueRecipients.length,
      },
    });

    const createdJobs = [];
    for (let i = 0; i < uniqueRecipients.length; i++) {
      const recipientEmail = uniqueRecipients[i];
      const scheduledAt = new Date(startDate.getTime() + i * effectiveDelayMs);

      const idempotencySource = data.clientRequestId
        ? `${data.clientRequestId}:${sender.id}:${recipientEmail}`
        : `${batch.id}:${recipientEmail}:${i}`;
      const idempotencyKey = crypto
        .createHash('sha256')
        .update(idempotencySource)
        .digest('hex')
        .slice(0, 32);

      // Idempotent upsert check
      const existing = await prisma.emailJob.findUnique({
        where: { idempotencyKey },
      });

      if (existing) {
        createdJobs.push(existing);
        continue;
      }

      const jobRecord = await prisma.emailJob.create({
        data: {
          idempotencyKey,
          batchId: batch.id,
          senderId: sender.id,
          senderEmail: sender.email,
          senderName: sender.name,
          recipientEmail,
          subject: data.subject,
          body: data.body,
          scheduledAt,
          originalSchedule: scheduledAt,
          delayBetweenMs: effectiveDelayMs,
          hourlyLimit: effectiveHourlyLimit,
          status: 'SCHEDULED',
        },
      });

      const bullJobId = await enqueueEmailJob({
        id: jobRecord.id,
        idempotencyKey: jobRecord.idempotencyKey,
        scheduledAt: jobRecord.scheduledAt,
      });

      const updatedRecord = await prisma.emailJob.update({
        where: { id: jobRecord.id },
        data: { bullJobId },
      });

      createdJobs.push(updatedRecord);
    }

    res.status(201).json({
      batchId: batch.id,
      scheduledCount: createdJobs.length,
      effectiveDelayMs,
      effectiveHourlyLimit,
      jobs: createdJobs,
    });
  } catch (err) {
    console.error('[POST /api/emails/schedule] Error:', err);
    res.status(500).json({ error: 'Failed to schedule email batch' });
  }
});

/**
 * GET /api/emails
 * Query params: tab (scheduled|sent|all), search, sender, status, page, limit
 */
emailRouter.get('/', async (req, res) => {
  try {
    const tab = String(req.query.tab || 'scheduled').toLowerCase();
    const search = String(req.query.search || '').trim();
    const sender = String(req.query.sender || '').trim();
    const statusFilter = String(req.query.status || '').trim().toUpperCase();
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));

    const where: Prisma.EmailJobWhereInput = {};

    if (tab === 'scheduled') {
      where.status = { in: ['SCHEDULED', 'PROCESSING', 'RATE_LIMITED', 'FAILED'] };
    } else if (tab === 'sent') {
      where.status = 'SENT';
    }

    if (
      statusFilter &&
      Object.values(EmailStatus).includes(statusFilter as EmailStatus)
    ) {
      where.status = statusFilter as EmailStatus;
    }

    if (sender) {
      where.senderEmail = sender;
    }

    if (search) {
      where.OR = [
        { recipientEmail: { contains: search, mode: 'insensitive' } },
        { subject: { contains: search, mode: 'insensitive' } },
        { senderEmail: { contains: search, mode: 'insensitive' } },
        { body: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [items, total, countsGrouped] = await Promise.all([
      prisma.emailJob.findMany({
        where,
        orderBy: tab === 'sent' ? { sentAt: 'desc' } : { scheduledAt: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.emailJob.count({ where }),
      prisma.emailJob.groupBy({
        by: ['status'],
        _count: { status: true },
      }),
    ]);

    const statusCounts: Record<string, number> = {
      SCHEDULED: 0,
      PROCESSING: 0,
      RATE_LIMITED: 0,
      SENT: 0,
      FAILED: 0,
      CANCELLED: 0,
    };
    for (const row of countsGrouped) {
      statusCounts[row.status] = row._count.status;
    }

    res.json({
      emails: items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      summary: {
        scheduledTabCount:
          statusCounts.SCHEDULED +
          statusCounts.PROCESSING +
          statusCounts.RATE_LIMITED +
          statusCounts.FAILED,
        sentTabCount: statusCounts.SENT,
        statusCounts,
      },
    });
  } catch (err) {
    console.error('[GET /api/emails] Error:', err);
    res.status(500).json({ error: 'Failed to fetch emails' });
  }
});

/**
 * GET /api/emails/:id
 */
emailRouter.get('/:id', async (req, res) => {
  try {
    const email = await prisma.emailJob.findUnique({
      where: { id: req.params.id },
    });
    if (!email) {
      res.status(404).json({ error: 'Email job not found' });
      return;
    }
    res.json({ email });
  } catch (err) {
    console.error('[GET /api/emails/:id] Error:', err);
    res.status(500).json({ error: 'Failed to fetch email details' });
  }
});

/**
 * POST /api/emails/:id/cancel
 */
emailRouter.post('/:id/cancel', async (req, res) => {
  try {
    const existing = await prisma.emailJob.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      res.status(404).json({ error: 'Email job not found' });
      return;
    }
    if (existing.status === 'SENT') {
      res.status(400).json({ error: 'Cannot cancel an already sent email' });
      return;
    }

    await removeEmailFromQueue(existing.bullJobId || existing.idempotencyKey);

    const updated = await prisma.emailJob.update({
      where: { id: existing.id },
      data: { status: 'CANCELLED' },
    });

    res.json({ email: updated });
  } catch (err) {
    console.error('[POST /api/emails/:id/cancel] Error:', err);
    res.status(500).json({ error: 'Failed to cancel email job' });
  }
});
