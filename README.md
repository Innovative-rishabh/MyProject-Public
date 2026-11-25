# ReachInbox — Full-Stack Email Job Scheduler

A full-stack email campaign scheduler and delivery dashboard built with **React + Vite + TypeScript + Tailwind CSS**, **Node.js + Express + TypeScript**, **BullMQ + Redis**, **PostgreSQL + Prisma**, **Nodemailer (Ethereal SMTP)**, and **Bull Board**.

---

## Architecture

```
┌────────────────────────┐       HTTP/REST       ┌──────────────────────────────┐
│  React + Vite Frontend │ ◄───────────────────► │  Express API Server (:4000)  │
│  (Tailwind Dark UI)    │                       │  - /api/emails/*             │
│  (:5173)               │                       │  - /api/senders              │
└────────────────────────┘                       │  - /admin/queues (Bull Board)│
                                                 └──────────────┬───────────────┘
                                                                │
                         ┌──────────────────────────────────────┴──────────────┐
                         ▼                                                     ▼
           ┌──────────────────────────┐                          ┌──────────────────────────┐
           │ PostgreSQL + Prisma      │                          │ Redis + BullMQ           │
           │ - EmailBatch             │                          │ - Delayed email jobs     │
           │ - EmailJob (idempotency, │                          │ - Hourly rate limit keys │
           │   status, previewUrl)    │                          │ - Per-sender delay slots │
           └──────────────────────────┘                          └──────────────┬───────────┘
                                                                                │
                                                                                ▼
                                                                 ┌──────────────────────────┐
                                                                 │ BullMQ Worker            │
                                                                 │ (WORKER_CONCURRENCY)     │
                                                                 │  └─► Ethereal SMTP       │
                                                                 └──────────────────────────┘
```

### Monorepo Structure

```
.
├── docker-compose.yml        # PostgreSQL 16 + Redis 7 services
├── package.json              # Root scripts (install:all, dev, build)
├── .env / .env.example       # Shared environment configuration
├── sample-recipients.csv     # Sample CSV for testing uploads
├── backend/
│   ├── prisma/schema.prisma  # EmailBatch & EmailJob schema
│   └── src/
│       ├── config/           # Env loader, Prisma client, Redis client
│       ├── queue/            # BullMQ queue, Bull Board adapter, startup reconciliation, worker
│       ├── routes/           # /api/emails and /api/senders endpoints
│       └── services/         # CSV parser, Ethereal SMTP manager, Redis rate-limit Lua scripts
└── frontend/
    └── src/
        ├── components/       # Sidebar, Header, EmailTable, ComposeModal, EmailDetailModal, StatusBadge
        ├── lib/api.ts        # Typed API client
        └── types/email.ts    # Shared frontend types
```

---

## Implemented Features

- **BullMQ Delayed Job Scheduling (No Cron):** Every recipient email is scheduled as a discrete BullMQ delayed job (`delay = scheduledAt - now`) persisted in Redis and tracked in PostgreSQL.
- **Persistence Across Server Restarts:** BullMQ keeps delayed/waiting jobs in Redis, and on startup `reconcilePendingJobsOnStartup()` reconciles any `SCHEDULED`, `RATE_LIMITED`, or interrupted `PROCESSING` rows in PostgreSQL back into BullMQ.
- **PostgreSQL + Prisma Persistence:** Stores batches, individual jobs, schedule timestamps, attempt counts, Ethereal message IDs, and Ethereal preview URLs.
- **Ethereal SMTP Delivery & Multiple Sender Accounts:** Configurable `SENDER_ACCOUNTS` JSON array. Automatically provisions and caches real Ethereal SMTP test accounts (`nodemailer.createTestAccount()`) when explicit SMTP credentials are omitted, and captures real `previewUrl` links for every sent email.
- **Redis-Backed Per-Sender Hourly Rate Limiting (Reschedules, Never Drops):** Uses an atomic Redis Lua script keyed by `ratelimit:hourly:<senderEmail>:<YYYY-MM-DD-HH>`. When a sender's hourly limit is reached, the worker updates DB status to `RATE_LIMITED` and moves the BullMQ job (`job.moveToDelayed(...)` + `DelayedError`) to a staggered slot in the next UTC hour window.
- **Concurrency-Safe Minimum Delay Between Sends:** Enforces `MIN_DELAY_BETWEEN_EMAILS_MS` (and per-batch `delayBetweenMs`) both at batch enqueue time and at send time across concurrent workers (`WORKER_CONCURRENCY`) using an atomic Redis slot reservation (`sender:next_slot:<senderEmail>`).
- **Idempotency:** Combines deterministic `idempotencyKey` (`jobId` in BullMQ + `@unique` column in PostgreSQL) with an atomic conditional database claim (`status IN ('SCHEDULED', 'RATE_LIMITED', 'FAILED') AND etherealMessageId IS NULL`) so the same email cannot be sent twice.
- **CSV Upload & Extraction:** Server-side CSV parsing (`POST /api/emails/parse-csv`) supporting headered CSVs and plain lists, deduplicating valid addresses and surfacing invalid rows.
- **Live Bull Board Queue UI:** Mounted at `/admin/queues` and embedded/linked directly in the dashboard.
- **Dark SaaS Dashboard:** Sidebar with live per-sender hourly quota bars, Scheduled Emails & Sent Emails tabs, search and sender filtering, loading/error/empty states, Compose modal, and Email Detail inspection modal.

---

## Setup & Running Locally

### 1. Environment Variables

Copy `.env.example` to `.env` (and `backend/.env.example` to `backend/.env`, `frontend/.env.example` to `frontend/.env`):

```bash
cp .env.example .env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Key configuration variables:
- `DATABASE_URL`: PostgreSQL connection string
- `REDIS_HOST` / `REDIS_PORT` / `REDIS_URL`: Redis connection
- `WORKER_CONCURRENCY`: BullMQ worker concurrency (default: `5`)
- `MIN_DELAY_BETWEEN_EMAILS_MS`: Global minimum delay between sends per sender in ms (default: `2000`)
- `DEFAULT_HOURLY_LIMIT`: Default hourly email cap per sender (default: `50`)
- `SENDER_ACCOUNTS`: JSON array of `{ id, name, email, host?, port?, user?, pass? }`

### 2. Start PostgreSQL & Redis

Using Docker Compose:
```bash
docker compose up -d
```

*(Or locally via Homebrew on macOS: `brew services start postgresql@16 && brew services start redis`.)*

### 3. Install Dependencies & Run Migrations

```bash
npm run install:all
npm run prisma:generate
npm --prefix backend run prisma:push
```

### 4. Start Backend & Frontend

```bash
npm run dev
```

- Frontend Dashboard: `http://localhost:5173`
- Backend API: `http://localhost:4000`
- Bull Board Queue Monitor: `http://localhost:4000/admin/queues`

---

## Known Limitations & Optional Features Not Implemented

- **Google OAuth / Slack OAuth & Notifications:** Deferred to prioritize core scheduler reliability, rate limiting, idempotency, and dashboard UX within the 60-minute build window.
- **Elasticsearch Indexing:** Search currently runs directly against PostgreSQL via Prisma (`ILIKE` / `insensitive` filtering across recipient, subject, sender, and body), which handles dashboard filtering cleanly without requiring an Elasticsearch cluster.
- **Authentication:** The dashboard currently operates as a single-workspace scheduler without user login sessions.
