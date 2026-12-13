const bcrypt = require('bcryptjs');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const sendResponse = require('../utils/sendResponse');
const { disconnectUser } = require('../realtime/socket');
const logError = require('../utils/logError');

const getMe = asyncHandler(async (req, res) => (
  sendResponse(res, 200, 'Profile retrieved successfully', req.user)
));

const updateMe = asyncHandler(async (req, res) => {
  if (req.body.name !== undefined) {
    req.user.name = req.body.name;
  }
  if (req.body.phone !== undefined) {
    req.user.phone = req.body.phone;
  }

  await req.user.save();
  return sendResponse(res, 200, 'Profile updated successfully', req.user);
});

const changePassword = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id).select('+passwordHash +sessionVersion');
  if (!user) {
    throw new ApiError(401, 'Authentication required');
  }

  const passwordMatches = await bcrypt.compare(req.body.currentPassword, user.passwordHash);

  if (!passwordMatches) {
    throw new ApiError(400, 'Current password is incorrect');
  }

  if (req.body.currentPassword === req.body.newPassword) {
    throw new ApiError(400, 'New password must be different from the current password');
  }

  user.passwordHash = await bcrypt.hash(req.body.newPassword, 10);
  user.sessionVersion += 1;
  await user.save();
  disconnectUser(user._id);

  return sendResponse(res, 200, 'Password updated successfully', null);
});

module.exports = { getMe, updateMe, changePassword };
