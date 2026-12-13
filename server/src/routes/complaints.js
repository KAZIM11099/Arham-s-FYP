const express = require('express');
const { z } = require('zod');
const {
  createComplaint,
  getMyComplaints,
} = require('../controllers/complaintController');
const protect = require('../middleware/protect');
const validate = require('../middleware/validate');

const objectId = /^[a-f\d]{24}$/i;
const createSchema = z.object({
  transactionId: z.string().regex(objectId, 'Transaction ID must be a valid ObjectId'),
  reason: z.enum(['promise_not_kept', 'fraud_scam', 'wrong_amount', 'other']),
  description: z.string().trim().min(10, 'Description must be at least 10 characters')
    .max(500, 'Description must be 500 characters or fewer'),
});
const pageQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(10),
});

const router = express.Router();

router.use(protect);
router.post('/', validate(createSchema), createComplaint);
router.get('/mine', validate(pageQuerySchema, 'query'), getMyComplaints);

module.exports = router;
