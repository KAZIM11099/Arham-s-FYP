const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const env = require('../config/env');

const protect = asyncHandler(async (req, res, next) => {
  const authorization = req.get('Authorization');
  const [scheme, token] = authorization ? authorization.split(' ') : [];

  if (scheme !== 'Bearer' || !token) {
    throw new ApiError(401, 'Authentication required');
  }

  let tokenData;
  try {
    tokenData = jwt.verify(token, env.jwtSecret);
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
      throw new ApiError(401, 'Invalid or expired token');
    }
    throw error;
  }

  if (!mongoose.isValidObjectId(tokenData.id)) {
    throw new ApiError(401, 'Invalid or expired token');
  }

  const user = await User.findById(tokenData.id).select('+sessionVersion');
  if (!user) {
    throw new ApiError(401, 'Invalid or expired token');
  }

  if ((tokenData.sessionVersion || 0) !== user.sessionVersion) {
    throw new ApiError(401, 'Invalid or expired token');
  }

  if (user.status === 'suspended') {
    throw new ApiError(403, 'Your account is suspended');
  }

  req.user = user;
  req.auth = {
    deviceId: tokenData.deviceId,
    isNewDevice: tokenData.isNewDevice,
    iat: tokenData.iat,
  };
  return next();
});

module.exports = protect;
