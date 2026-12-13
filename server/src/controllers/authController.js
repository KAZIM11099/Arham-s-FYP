const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const LoginLog = require('../models/LoginLog');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const sendResponse = require('../utils/sendResponse');
const writeLoginLog = require('../services/loginLogService');
const env = require('../config/env');

function createToken(user, deviceId, isNewDevice) {
  return jwt.sign({
    id: user.id,
    role: user.role,
    sessionVersion: user.sessionVersion || 0,
    deviceId,
    isNewDevice,
  }, env.jwtSecret, { expiresIn: '7d' });
}

const register = asyncHandler(async (req, res) => {
  const { name, email, password, deviceId } = req.body;
  const existingUser = await User.findOne({ email });

  if (existingUser) {
    throw new ApiError(409, 'An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({ name, email, passwordHash });

  await writeLoginLog(req, {
    user,
    email,
    deviceId,
    success: true,
    isNewDevice: false,
  });

  const token = createToken(user, deviceId, false);
  return sendResponse(res, 201, 'Account registered successfully', { user, token });
});

const login = asyncHandler(async (req, res) => {
  const { email, password, deviceId } = req.body;
  const user = await User.findOne({ email }).select('+passwordHash +sessionVersion');

  if (!user) {
    await writeLoginLog(req, { email, deviceId, success: false });
    throw new ApiError(401, 'Invalid email or password');
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    await writeLoginLog(req, { user, email, deviceId, success: false });
    throw new ApiError(401, 'Invalid email or password');
  }

  if (user.status === 'suspended') {
    await writeLoginLog(req, { user, email, deviceId, success: false });
    throw new ApiError(403, 'Your account is suspended');
  }

  const previousSuccessfulLogin = await LoginLog.exists({
    userId: user._id,
    deviceId,
    success: true,
  });
  const isNewDevice = !previousSuccessfulLogin;

  await writeLoginLog(req, {
    user,
    email,
    deviceId,
    success: true,
    isNewDevice,
  });

  const token = createToken(user, deviceId, isNewDevice);
  return sendResponse(res, 200, 'Login successful', { user, token });
});

module.exports = { register, login };
