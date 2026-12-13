const User = require('../models/User');
const TrustHistory = require('../models/TrustHistory');
const trustService = require('../services/trustService');
const asyncHandler = require('../utils/asyncHandler');
const getTrustLevel = require('../utils/trustLevel');
const sendResponse = require('../utils/sendResponse');

const levelDetails = [
  { name: 'Highly Trusted', min: 80, max: 100, color: 'green' },
  { name: 'Trusted', min: 60, max: 79, color: 'yellow-green' },
  { name: 'Caution', min: 40, max: 59, color: 'orange' },
  { name: 'Risky', min: 0, max: 39, color: 'red' },
];

const getMyTrust = asyncHandler(async (req, res) => {
  const result = await trustService.computeTrust(req.user._id);
  const latestHistory = await TrustHistory.findOne({ userId: req.user._id })
    .sort({ createdAt: -1 })
    .select('createdAt')
    .lean();

  return sendResponse(res, 200, 'Trust score retrieved successfully', {
    score: result.finalScore,
    level: result.level,
    confidence: result.confidence,
    rawScore: result.rawScore,
    factors: result.factors,
    updatedAt: latestHistory?.createdAt || req.user.updatedAt,
  });
});

const getMyTrustHistory = asyncHandler(async (req, res) => {
  const records = await TrustHistory.find({ userId: req.user._id })
    .sort({ createdAt: -1 })
    .limit(req.validatedQuery.limit)
    .select('score breakdown.reason createdAt')
    .lean();

  if (records.length === 0) {
    const result = await trustService.computeTrust(req.user._id);
    return sendResponse(res, 200, 'Trust score history retrieved successfully', [{
      score: result.finalScore,
      level: result.level,
      reason: 'starting_point',
      createdAt: new Date(),
    }]);
  }

  const history = records.reverse().map((record) => ({
    score: record.score,
    level: getTrustLevel(record.score),
    reason: record.breakdown?.reason || 'Trust score recalculated',
    createdAt: record.createdAt,
  }));
  return sendResponse(res, 200, 'Trust score history retrieved successfully', history);
});

const getTrustLevels = asyncHandler(async (req, res) => (
  sendResponse(res, 200, 'Trust levels retrieved successfully', levelDetails)
));

const recalculateUserTrust = asyncHandler(async (req, res) => {
  const result = await trustService.recalculateTrust(req.params.userId, 'admin_manual');
  return sendResponse(res, 200, 'User trust score recalculated successfully', result);
});

const recalculateAllTrust = asyncHandler(async (req, res) => {
  const users = await User.find().select('_id').lean();
  const result = await trustService.recalculateMany(
    users.map((user) => user._id),
    'admin_manual',
  );
  return sendResponse(res, 200, 'Trust scores recalculated', result);
});

module.exports = {
  getMyTrust,
  getMyTrustHistory,
  getTrustLevels,
  recalculateUserTrust,
  recalculateAllTrust,
};
