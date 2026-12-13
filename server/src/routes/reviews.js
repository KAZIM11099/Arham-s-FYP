const express = require('express');
const { z } = require('zod');
const reviewConfig = require('../config/reviewConfig');
const {
  createReview,
  getMyReviews,
  getUserReviews,
} = require('../controllers/reviewController');
const protect = require('../middleware/protect');
const validate = require('../middleware/validate');

const objectId = /^[a-f\d]{24}$/i;
const createSchema = z.object({
  transactionId: z.string().regex(objectId, 'Transaction ID must be a valid ObjectId'),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(reviewConfig.commentMaxLength).optional(),
});
const idParamsSchema = z.object({
  id: z.string().regex(objectId, 'User ID must be a valid ObjectId'),
});
const pageQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(10),
});

const router = express.Router();

router.use(protect);
router.post('/', validate(createSchema), createReview);
router.get('/user/:id', validate(idParamsSchema, 'params'), validate(pageQuerySchema, 'query'), getUserReviews);
router.get('/mine', validate(pageQuerySchema, 'query'), getMyReviews);

module.exports = router;
