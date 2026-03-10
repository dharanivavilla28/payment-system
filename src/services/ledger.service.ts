import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient();

export class LedgerService {
    /**
     * Executes a double-entry payment transaction atomically.
     */
    static async processTransaction(data: {
        creditAccountId: string;
        debitAccountId: string;
        amount: number;
        idempotencyKey: string;
        currency?: string;
    }) {
        const { creditAccountId, debitAccountId, amount, idempotencyKey, currency = 'USD' } = data;

        if (amount <= 0) {
            throw new Error(`Invalid amount: ${amount}`);
        }

        if (creditAccountId === debitAccountId) {
            throw new Error('Credit and Debit accounts cannot be the same account');
        }

        // Use Prisma's interactive transaction to ensure atomicity
        return await prisma.$transaction(async (tx) => {
            // 1. Check if Transaction already strictly exists
            const existingTx = await tx.transaction.findUnique({
                where: { idempotencyKey }
            });

            if (existingTx) {
                // Should be caught by Redis idempotency check normally, but keeping as safeguard
                return { transaction: existingTx, message: 'Transaction already executed' };
            }

            // 2. Lock Debit Account and Check Balance
            // We use raw query for SELECT FOR UPDATE to prevent race conditions during concurrent reads
            const debitAccountRaw = await tx.$queryRaw<any[]>`SELECT id, balance FROM "Account" WHERE id = ${debitAccountId} FOR UPDATE`;
            
            if (!debitAccountRaw || debitAccountRaw.length === 0) {
                throw new Error('Debit account not found');
            }
            
            const debitAccountBalance = parseFloat(debitAccountRaw[0].balance);
            if (debitAccountBalance < amount) {
                throw new Error('Insufficient funds');
            }

            // 3. Lock Credit Account
            const creditAccountRaw = await tx.$queryRaw<any[]>`SELECT id FROM "Account" WHERE id = ${creditAccountId} FOR UPDATE`;
            
            if (!creditAccountRaw || creditAccountRaw.length === 0) {
                throw new Error('Credit account not found');
            }

            // 4. Create the main Transaction record
            const transaction = await tx.transaction.create({
                data: {
                    idempotencyKey,
                    amount,
                    currency,
                    status: 'SUCCESS'
                }
            });

            // 5. Update balances and create the Ledger Entry double-record
            // Debit decrement
            await tx.account.update({
                where: { id: debitAccountId },
                data: { balance: { decrement: amount } }
            });

            // Credit increment
            await tx.account.update({
                where: { id: creditAccountId },
                data: { balance: { increment: amount } }
            });

            // Ledger Entry to satisfy strict accounting history
            await tx.ledgerEntry.create({
                data: {
                    transactionId: transaction.id,
                    creditAccountId,
                    debitAccountId,
                    amount
                }
            });

            return { transaction, message: 'Transaction successful' };
        });
    }
}
