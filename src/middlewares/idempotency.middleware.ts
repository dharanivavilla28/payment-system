import { Request, Response, NextFunction } from 'express';
import { redisClient } from '../services/redis.service';

/**
 * Idempotency Middleware.
 * Ensures that requests with the same Idempotency-Key are processed exactly once.
 */
export const idempotencyMiddleware = async (req: Request, res: Response, next: NextFunction) => {
    const idempotencyKey = req.headers['idempotency-key'] as string;

    if (!idempotencyKey) {
        return res.status(400).json({ error: 'Idempotency-Key header is required' });
    }

    try {
        // Attempt to store the key with a non-existent condition (NX) 
        // Sets expiry to 24 hours
        const isNewRequest = await redisClient.set(`idempotency:${idempotencyKey}`, 'processing', 'EX', 86400, 'NX');

        if (!isNewRequest) {
            // Check current status
            const status = await redisClient.get(`idempotency:${idempotencyKey}`);
            if (status === 'processing') {
                return res.status(409).json({ error: 'Concurrent transaction in progress. Please try again or wait for completion.' });
            }
            if (status === 'completed') {
                return res.status(200).json({ message: 'Transaction previously completed', cached: true });
            }
        }

        // Proceed if key was newly set
        next();
    } catch (error) {
        console.error('Idempotency check failed:', error);
        next(error);
    }
};
