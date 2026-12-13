const express = require('express');
const { z } = require('zod');
const { login, register } = require('../controllers/authController');
const validate = require('../middleware/validate');

const passwordSchema = z.string()
  .min(8, 'Password must be at least 8 characters')
  .regex(/[A-Za-z]/, 'Password must include at least one letter')
  .regex(/[0-9]/, 'Password must include at least one number');
const deviceIdSchema = z.string().trim().min(1, 'Device ID is required').max(200);
const emailSchema = z.string().trim().email('Enter a valid email address').transform((value) => value.toLowerCase());

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(50, 'Name must be 50 characters or fewer'),
  email: emailSchema,
  password: passwordSchema,
  deviceId: deviceIdSchema,
}).strict();

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required'),
  deviceId: deviceIdSchema,
}).strict();

const router = express.Router();

router.post('/register', validate(registerSchema), register);
router.post('/login', validate(loginSchema), login);

module.exports = router;
