const express = require('express');
const { z } = require('zod');
const { ping } = require('../controllers/adminController');
const adminPanelController = require('../controllers/adminPanelController');
const aiAdminController = require('../controllers/aiAdminController');
const {
  recalculateAllTrust,
  recalculateUserTrust,
} = require('../controllers/trustController');
const {
  listComplaints,
  updateComplaint,
} = require('../controllers/adminComplaintController');
const {
  hideReview,
  listReviews,
} = require('../controllers/adminReviewController');
const protect = require('../middleware/protect');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');

const router = express.Router();
const userParamsSchema = z.object({
  userId: z.string().regex(/^[a-f\d]{24}$/i, 'User ID must be a valid ObjectId'),
});
const idParamsSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'ID must be a valid ObjectId'),
});
const pageQuerySchema = z.object({
  status: z.enum(['pending', 'resolved', 'rejected']).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});
const reviewQuerySchema = z.object({
  flagged: z.enum(['true', 'false']).default('true').transform((value) => value === 'true'),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});
const statsChartQuerySchema = z.object({
  days: z.coerce.number().int().positive().max(60).default(14),
});
const transactionQuerySchema = z.object({
  status: z.enum([
    'pending',
    'awaiting_verification',
    'on_hold',
    'approved',
    'completed',
    'rejected',
    'blocked',
  ]).optional(),
  decision: z.enum(['approve', 'otp', 'hold', 'block']).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});
const usersQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'suspended']).optional(),
  role: z.enum(['user', 'admin']).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});
const updateComplaintSchema = z.object({
  status: z.enum(['resolved', 'rejected']),
  adminNote: z.string().trim().max(500, 'Admin note must be 500 characters or fewer').optional(),
});
const decideTransactionSchema = z.object({
  action: z.enum(['approve', 'reject']),
  note: z.string().trim().max(300, 'Note must be 300 characters or fewer').optional(),
  fraudType: z.enum(['ato', 'scam_receiver', 'collusion', 'unsure']).optional(),
}).transform(({ fraudType, ...body }) => (
  body.action === 'reject' && fraudType ? { ...body, fraudType } : body
));
const retrainSchema = z.object({
  includeSimulated: z.boolean(),
});
const promoteSchema = z.object({
  version: z.string().regex(/^\d+\.\d+\.\d+$/, 'Version must use semantic version format'),
});
const updateUserStatusSchema = z.object({
  status: z.enum(['active', 'suspended']),
  reason: z.string().trim().max(200).optional(),
}).superRefine((body, context) => {
  if (body.status === 'suspended' && !body.reason) {
    context.addIssue({
      code: 'custom',
      path: ['reason'],
      message: 'A reason is required when suspending a user',
    });
  }
});

router.get('/ping', protect, requireRole('admin'), ping);
router.get('/stats', protect, requireRole('admin'), adminPanelController.getStats);
router.get(
  '/stats/charts',
  protect,
  requireRole('admin'),
  validate(statsChartQuerySchema, 'query'),
  adminPanelController.getCharts,
);
router.get(
  '/transactions',
  protect,
  requireRole('admin'),
  validate(transactionQuerySchema, 'query'),
  adminPanelController.listTransactions,
);
router.get(
  '/transactions/:id',
  protect,
  requireRole('admin'),
  validate(idParamsSchema, 'params'),
  adminPanelController.getTransactionDetails,
);
router.patch(
  '/transactions/:id',
  protect,
  requireRole('admin'),
  validate(idParamsSchema, 'params'),
  validate(decideTransactionSchema),
  adminPanelController.decideTransaction,
);
router.get(
  '/users',
  protect,
  requireRole('admin'),
  validate(usersQuerySchema, 'query'),
  adminPanelController.listUsers,
);
router.get(
  '/users/:id',
  protect,
  requireRole('admin'),
  validate(idParamsSchema, 'params'),
  adminPanelController.getUserDetails,
);
router.patch(
  '/users/:id/status',
  protect,
  requireRole('admin'),
  validate(idParamsSchema, 'params'),
  validate(updateUserStatusSchema),
  adminPanelController.updateUserStatus,
);
router.get(
  '/fraud-config',
  protect,
  requireRole('admin'),
  adminPanelController.getFraudConfig,
);
router.get(
  '/badges',
  protect,
  requireRole('admin'),
  adminPanelController.getBadges,
);
router.get('/ai/labels', protect, requireRole('admin'), aiAdminController.getLabels);
router.post(
  '/ai/retrain',
  protect,
  requireRole('admin'),
  validate(retrainSchema),
  aiAdminController.startRetrain,
);
router.get(
  '/ai/retrain/status',
  protect,
  requireRole('admin'),
  aiAdminController.getRetrainStatus,
);
router.get('/ai/models', protect, requireRole('admin'), aiAdminController.getModels);
router.post(
  '/ai/promote',
  protect,
  requireRole('admin'),
  validate(promoteSchema),
  aiAdminController.promote,
);
router.post('/ai/rollback', protect, requireRole('admin'), aiAdminController.rollback);
router.get('/ai/events', protect, requireRole('admin'), aiAdminController.getEvents);
router.get(
  '/complaints',
  protect,
  requireRole('admin'),
  validate(pageQuerySchema, 'query'),
  listComplaints,
);
router.patch(
  '/complaints/:id',
  protect,
  requireRole('admin'),
  validate(idParamsSchema, 'params'),
  validate(updateComplaintSchema),
  updateComplaint,
);
router.get(
  '/reviews',
  protect,
  requireRole('admin'),
  validate(reviewQuerySchema, 'query'),
  listReviews,
);
router.patch(
  '/reviews/:id/hide',
  protect,
  requireRole('admin'),
  validate(idParamsSchema, 'params'),
  hideReview,
);
router.post(
  '/trust/recalculate-all',
  protect,
  requireRole('admin'),
  recalculateAllTrust,
);
router.post(
  '/trust/recalculate/:userId',
  protect,
  requireRole('admin'),
  validate(userParamsSchema, 'params'),
  recalculateUserTrust,
);

module.exports = router;
