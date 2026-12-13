const express = require('express');
const { z } = require('zod');
const protect = require('../middleware/protect');
const validate = require('../middleware/validate');
const {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} = require('../controllers/notificationController');

const querySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(10),
});
const paramsSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'Notification ID must be a valid ObjectId'),
});

const router = express.Router();

router.use(protect);
router.get('/', validate(querySchema, 'query'), getNotifications);
router.patch('/read-all', markAllNotificationsRead);
router.patch('/:id/read', validate(paramsSchema, 'params'), markNotificationRead);

module.exports = router;
