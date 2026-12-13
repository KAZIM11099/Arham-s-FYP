const express = require('express');
const { z } = require('zod');
const { getTopUps, getWallet, topUpWallet } = require('../controllers/walletController');
const protect = require('../middleware/protect');
const validate = require('../middleware/validate');

const topUpSchema = z.object({
  amount: z.number().min(100, 'Top-up amount must be at least 100').max(50000, 'Top-up amount cannot exceed 50000'),
});

const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().default(10),
});

const router = express.Router();

router.use(protect);
router.get('/', getWallet);
router.post('/topup', validate(topUpSchema), topUpWallet);
router.get('/topups', validate(paginationSchema, 'query'), getTopUps);

module.exports = router;
