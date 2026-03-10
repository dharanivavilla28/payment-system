# Distributed Payment Processing System

A high-throughput, horizontally scalable backend system designed for processing financial transactions reliably.

## Architecture Highlights
- **Double-Entry Ledger Engine:** Ensures strict financial consistency across accounts using PostgreSQL and Prisma transactions. Total assets must always equal liabilities and equity. Atomicity guarantees that no partial credits or debits occur.
- **Idempotency Layer:** API endpoints are protected against duplicate charging using an idempotency middleware powered by Redis. Network retries will not result in double-spending.
- **Event-Driven Queues:** Heavy processing is offloaded to asynchronous background worker queues using BullMQ and Redis. Allowing the API to acknowledge (202 Accepted) transactions instantly while they process reliably in the background.

## Technology Stack
- **Node.js & TypeScript:** Core runtime and type-safe environment.
- **Express:** API routing and middleware management.
- **PostgreSQL:** Primary ACID database maintaining strict ledger entries.
- **Redis & BullMQ:** Distributed caching, idempotency locks, and message queuing.
- **Prisma ORM:** Database interfacing and strict types.

## How to Run Locally

1. **Start Infrastructure Services**
Run the PostgreSQL and Redis instances locally using Docker:
```bash
docker-compose up -d
```

2. **Install Dependencies**
```bash
npm install
```

3. **Initialize Database**
Push the Prisma double-entry schema to the running PostgreSQL database:
```bash
npx prisma generate
npx prisma db push
```

4. **Run the Back-End Engine**
Deploy the API and Worker consumers:
```bash
npm run dev
```

## Payment Flow Execution
1. The user application generates a unique `Idempotency-Key` (UUID).
2. A `POST /api/payments/process` request is sent containing the `creditAccountId`, `debitAccountId`, and `amount`.
3. The `idempotencyMiddleware` checks Redis. If the key exists, the transaction stops and returns the cached result.
4. The `PaymentController` immediately places the request onto a BullMQ list.
5. The `paymentWorker` picks up the transaction and routes it to the `LedgerService`.
6. Atomic database row locks (`SELECT FOR UPDATE`) are acquired on both the debit and credit accounts simultaneously to prevent race conditions.
7. Funds are moved, and a `LedgerEntry` receipt is logged permanently.
8. The Redis key is marked as `completed`.
