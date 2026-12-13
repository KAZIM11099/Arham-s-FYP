const express = require('express');
const { z } = require('zod');
const { changePassword, getMe, updateMe } = require('../controllers/userController');
const { getPublicProfile, searchUsers } = require('../controllers/userDirectoryController');
const protect = require('../middleware/protect');
const validate = require('../middleware/validate');

const passwordSchema = z.string()
  .min(8, 'Password must be at least 8 characters')
  .regex(/[A-Za-z]/, 'Password must include at least one letter')
  .regex(/[0-9]/, 'Password must include at least one number');

const profileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(50, 'Name must be 50 characters or fewer').optional(),
  phone: z.string().trim().max(30, 'Phone must be 30 characters or fewer').optional(),
}).refine((value) => Object.keys(value).length > 0, {
  message: 'Provide a name or phone to update',
}).strict();

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: passwordSchema,
}).strict();

const searchSchema = z.object({
  q: z.string().trim().min(2, 'Search query must be at least 2 characters'),
});

const publicProfileParamsSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, 'User ID must be a valid ObjectId'),
});

const router = express.Router();

router.use(protect);
router.get('/search', validate(searchSchema, 'query'), searchUsers);
router.get('/me', getMe);
router.patch('/me', validate(profileSchema), updateMe);
router.patch('/me/password', validate(changePasswordSchema), changePassword);
router.get('/:id/public', validate(publicProfileParamsSchema, 'params'), getPublicProfile);

module.exports = router;
