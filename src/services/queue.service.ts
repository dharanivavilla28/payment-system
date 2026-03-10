import { Queue, Worker, Job } from 'bullmq';
import { redisClient } from './redis.service';
import { LedgerService } from './ledger.service';

const PAYMENT_QUEUE_NAME = 'payment_transactions';

// Create the payment queue
export const paymentQueue = new Queue<{ idempotencyKey: string; creditAccountId: string; debitAccountId: string; amount: number; currency?: string }>(
    PAYMENT_QUEUE_NAME,
    { connection: redisClient }
);

// Worker to process transactions
export const paymentWorker = new Worker(
    PAYMENT_QUEUE_NAME,
    async (job: Job) => {
        const { idempotencyKey, creditAccountId, debitAccountId, amount, currency } = job.data;
        
        console.log(`Processing job ${job.id} - ${idempotencyKey}`);

        try {
            const { transaction, message } = await LedgerService.processTransaction({
                creditAccountId,
                debitAccountId,
                amount,
                idempotencyKey,
                currency
            });

            // Mark idempotency key as completed so API knows the status
            await redisClient.set(`idempotency:${idempotencyKey}`, 'completed', 'EX', 86400);

            console.log(`Job ${job.id} completed successfully`);
            return { transactionId: transaction.id, message };

        } catch (error: any) {
            console.error(`Job ${job.id} failed:`, error.message);
            // Mark idempotency key as failed so it can be retried optionally
            await redisClient.del(`idempotency:${idempotencyKey}`);
            throw error;
        }
    },
    { 
        connection: redisClient,
        concurrency: 5 // Process 5 transactions concurrently
    }
);

paymentWorker.on('failed', (job, err) => {
    console.error(`Job ${job?.id} has failed with ${err.message}`);
});
