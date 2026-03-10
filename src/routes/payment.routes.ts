import { Router } from 'express';
import { PaymentController } from '../controllers/payment.controller';
import { idempotencyMiddleware } from '../middlewares/idempotency.middleware';

const router = Router();

// Route to process standard payments
// Applies the idempotency middleware first, then routes to controller
router.post('/process', idempotencyMiddleware, PaymentController.processPayment);

export { router as paymentRoutes };
