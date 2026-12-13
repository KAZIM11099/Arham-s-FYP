const express = require('express');
const { z } = require('zod');
const {
  createTransaction,
  verifyTransactionOtp,
  cancelTransaction,
  getTransaction,
  getTransactions,
} = require('../controllers/transactionController');
const protect = require('../middleware/protect');
const validate = require('../middleware/validate');
const transactionStatuses = [
  'pending',
  'awaiting_verification',
  'on_hold',
  'approved',
  'completed',
  'rejected',
  'blocked',
];
const dateQuery = z.string().refine((value) => (
  /^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(value) && !Number.isNaN(Date.parse(value))
), 'Enter a valid ISO date');

const createSchema = z.object({
  receiverId: z.string().regex(/^[a-f\d]{24}$/i, 'Receiver ID must be a valid ObjectId'),
  amount: z.number()
    .min(1, 'Amount must be at least 1')
    .max(50000, 'Amount cannot exceed 50000')
    .refine((amount) => Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-8, 'Amount cannot have more than 2 decimal places'),
  description: z.string().trim().min(1, 'Description is required').max(200, 'Description must be 200 characters or fewer'),
});

const querySchema = z.object({
  type: z.enum(['sent', 'received', 'all']).default('all'),
  status: z.enum(transactionStatuses).optional(),
  from: dateQuery.optional().transform((value) => value ? new Date(value) : undefined),
  to: dateQuery.optional().transform((value) => value ? new Date(value) : undefined),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(10),
}).refine((query) => !query.from || !query.to || query.from <= query.to, {
  message: '"from" must be earlier than or equal to "to"',
  path: ['from'],
});

const paramsSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'Transaction ID must be a valid ObjectId'),
});
const verifyOtpSchema = z.object({
  code: z.string().regex(/^\d{6}$/, 'Verification code must contain 6 digits'),
});

const router = express.Router();

router.use(protect);
router.post('/', validate(createSchema), createTransaction);
router.post('/:id/verify-otp', validate(paramsSchema, 'params'), validate(verifyOtpSchema), verifyTransactionOtp);
router.post('/:id/cancel', validate(paramsSchema, 'params'), cancelTransaction);
router.get('/', validate(querySchema, 'query'), getTransactions);
router.get('/:id', validate(paramsSchema, 'params'), getTransaction);

module.exports = router;
