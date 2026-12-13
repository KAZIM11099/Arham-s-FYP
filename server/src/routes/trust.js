const express = require('express');
const { z } = require('zod');
const {
  getMyTrust,
  getMyTrustHistory,
  getTrustLevels,
} = require('../controllers/trustController');
const protect = require('../middleware/protect');
const validate = require('../middleware/validate');

const historyQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(100).default(30),
});

const router = express.Router();

router.use(protect);
router.get('/me', getMyTrust);
router.get('/me/history', validate(historyQuerySchema, 'query'), getMyTrustHistory);
router.get('/levels', getTrustLevels);

module.exports = router;
