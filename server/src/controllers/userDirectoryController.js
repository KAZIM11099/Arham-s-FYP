const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const getTrustLevel = require('../utils/trustLevel');
const sendResponse = require('../utils/sendResponse');

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function maskEmail(email) {
  const [localPart, domain] = email.split('@');
  return `${localPart[0]}***@${domain}`;
}

const searchUsers = asyncHandler(async (req, res) => {
  const query = new RegExp(escapeRegex(req.validatedQuery.q), 'i');
  const users = await User.find({
    _id: { $ne: req.user._id },
    status: 'active',
    $or: [{ name: query }, { email: query }],
  })
    .select('name email trustScore')
    .limit(10);

  const results = users.map((user) => ({
    id: user.id,
    name: user.name,
    maskedEmail: maskEmail(user.email),
    trustScore: user.trustScore,
    trustLevel: getTrustLevel(user.trustScore),
  }));

  return sendResponse(res, 200, 'Users found', results);
});

const getPublicProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).select('name trustScore createdAt');
  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  return sendResponse(res, 200, 'Public profile retrieved successfully', {
    id: user.id,
    name: user.name,
    trustScore: user.trustScore,
    trustLevel: getTrustLevel(user.trustScore),
    memberSince: user.createdAt,
  });
});

module.exports = { searchUsers, getPublicProfile };
