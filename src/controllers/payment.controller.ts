import { Request, Response } from 'express';
import { paymentQueue } from '../services/queue.service';

export class PaymentController {
    /**
     * Process a new payment dynamically using the message queue
     */
    static async processPayment(req: Request, res: Response) {
        const idempotencyKey = req.headers['idempotency-key'] as string;
        const { creditAccountId, debitAccountId, amount, currency } = req.body;

        if (!creditAccountId || !debitAccountId || amount == null) {
            return res.status(400).json({ error: 'Missing required payment fields (creditAccountId, debitAccountId, amount)' });
        }

        try {
            // Push the requested transaction into the queue for asynchronous background processing
            // The worker will handle the double-entry accounting in LedgerService
            const job = await paymentQueue.add(
                idempotencyKey, 
                { idempotencyKey, creditAccountId, debitAccountId, amount, currency },
                { jobId: idempotencyKey } // Avoids re-queuing duplicate active jobs in BullMQ natively
            );

            return res.status(202).json({
                message: 'Payment accepted and added to queue',
                jobId: job.id,
                idempotencyKey
            });

        } catch (error: any) {
            console.error('Payment controller error:', error);
            return res.status(500).json({ error: 'Failed to queue payment' });
        }
    }
}
