const Complaint = require('../models/Complaint');
const Review = require('../models/Review');
const Transaction = require('../models/Transaction');
const TrustHistory = require('../models/TrustHistory');
const User = require('../models/User');
const trustConfig = require('../config/trustConfig');
const ApiError = require('../utils/ApiError');
const getTrustLevel = require('../utils/trustLevel');
const logError = require('../utils/logError');

const finalStatuses = ['completed', 'rejected', 'blocked'];

function roundToOneDecimal(value) {
  return Math.round(value * 10) / 10;
}

function clamp(value) {
  return Math.min(1, Math.max(0, value));
}

function makeFactor(key, label, weight, value, detail) {
  const safeValue = clamp(value);
  return {
    key,
    label,
    weight,
    value: safeValue,
    points: roundToOneDecimal(safeValue * weight),
    detail,
  };
}

async function computeTrust(userId) {
  const user = await User.findById(userId).select('createdAt phone');
  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  const userFilter = {
    $or: [{ senderId: user._id }, { receiverId: user._id }],
  };
  const fraudSince = new Date(Date.now() - trustConfig.fraudWindowDays * 24 * 60 * 60 * 1000);
  const [finalTransactions, receivedReviews, complaintGroups, fraudFlagCount] = await Promise.all([
    Transaction.find({ ...userFilter, status: { $in: finalStatuses } })
      .select('status')
      .lean(),
    Review.find({ revieweeId: user._id })
      .select('rating weight')
      .lean(),
    Complaint.aggregate([
      { $match: { againstUserId: user._id } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Transaction.countDocuments({
      ...userFilter,
      decision: { $in: ['hold', 'block'] },
      createdAt: { $gte: fraudSince },
    }),
  ]);

  const completedCount = finalTransactions.filter((transaction) => (
    transaction.status === 'completed'
  )).length;
  const finalCount = finalTransactions.length;
  const successValue = finalCount < 5
    ? (completedCount + trustConfig.neutralSuccess * (5 - finalCount)) / 5
    : completedCount / finalCount;

  const weightedReviews = receivedReviews.filter((review) => review.weight > 0);
  const totalReviewWeight = weightedReviews.reduce((sum, review) => sum + review.weight, 0);
  const weightedAverage = totalReviewWeight > 0
    ? weightedReviews.reduce((sum, review) => sum + review.rating * review.weight, 0) / totalReviewWeight
    : trustConfig.neutralRating * 5;
  const ratingCount = weightedReviews.length;
  const ratingValue = ratingCount === 0
    ? trustConfig.neutralRating
    : ratingCount < 3
      ? ((weightedAverage / 5) * ratingCount
        + trustConfig.neutralRating * (3 - ratingCount)) / 3
      : weightedAverage / 5;

  const accountAgeDays = Math.max(0, Math.floor(
    (Date.now() - user.createdAt.getTime()) / (24 * 60 * 60 * 1000),
  ));
  const hasPhone = Boolean(user.phone && user.phone.trim());
  const ageValue = trustConfig.ageShare
    * Math.min(accountAgeDays / trustConfig.ageFullDays, 1)
    + trustConfig.profileShare * (hasPhone ? 1 : 0);

  const complaintCounts = complaintGroups.reduce((counts, group) => ({
    ...counts,
    [group._id]: group.count,
  }), {});
  const weightedComplaintCount = Object.entries(trustConfig.complaintWeights)
    .reduce((sum, [status, weight]) => sum + (complaintCounts[status] || 0) * weight, 0);
  const complaintValue = Math.max(
    0,
    1 - weightedComplaintCount / trustConfig.complaintMaxCount,
  );
  const fraudValue = Math.max(0, 1 - fraudFlagCount / trustConfig.fraudFlagMaxCount);

  const factors = [
    makeFactor(
      'successRate',
      'Successful Transactions',
      trustConfig.weights.successRate,
      successValue,
      `${completedCount} of ${finalCount} final Transactions were completed; newer accounts receive a neutral starting rate.`,
    ),
    makeFactor(
      'rating',
      'Ratings received',
      trustConfig.weights.rating,
      ratingValue,
      receivedReviews.length === 0
        ? 'No Reviews received yet; a neutral rating is used.'
        : `${ratingCount} Reviews with positive weight contribute to this weighted rating.`,
    ),
    makeFactor(
      'ageVerification',
      'Account age and profile',
      trustConfig.weights.ageVerification,
      ageValue,
      `Account age is ${accountAgeDays} days and a phone number is ${hasPhone ? 'added' : 'not added'}.`,
    ),
    makeFactor(
      'complaints',
      'Complaints',
      trustConfig.weights.complaints,
      complaintValue,
      `${weightedComplaintCount} weighted complaint points are counted against this account.`,
    ),
    makeFactor(
      'fraudFlags',
      'Fraud flags',
      trustConfig.weights.fraudFlags,
      fraudValue,
      `${fraudFlagCount} held or blocked Transactions were found in the last ${trustConfig.fraudWindowDays} days.`,
    ),
  ];

  const rawScore = Math.round(factors.reduce((sum, factor) => sum + factor.points, 0));
  const activityCount = finalCount + receivedReviews.length;
  const confidence = Math.min(1, activityCount / trustConfig.confidenceActivityTarget);
  const finalScore = Math.min(100, Math.max(0, Math.round(
    trustConfig.startScore * (1 - confidence) + rawScore * confidence,
  )));

  return {
    rawScore,
    confidence,
    finalScore,
    level: getTrustLevel(finalScore),
    factors,
  };
}

async function recalculateTrust(userId, reason) {
  const user = await User.findById(userId);
  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  const result = await computeTrust(user._id);
  const hasHistory = await TrustHistory.exists({ userId: user._id });
  const scoreChanged = user.trustScore !== result.finalScore;

  if (scoreChanged) {
    user.trustScore = result.finalScore;
    await user.save();
  }

  if (scoreChanged || !hasHistory) {
    await TrustHistory.create({
      userId: user._id,
      score: result.finalScore,
      breakdown: {
        factors: result.factors,
        rawScore: result.rawScore,
        confidence: result.confidence,
        level: result.level,
        reason,
      },
    });
  }

  return result;
}

async function recalculateMany(userIds, reason) {
  const uniqueIds = [...new Map(userIds.map((id) => [String(id), id])).values()];
  let succeeded = 0;

  for (const userId of uniqueIds) {
    try {
      await recalculateTrust(userId, reason);
      succeeded += 1;
    } catch (error) {
      logError(`Trust recalculation failed for user ${userId}`, error);
    }
  }

  return {
    processed: uniqueIds.length,
    succeeded,
    failed: uniqueIds.length - succeeded,
  };
}

module.exports = {
  computeTrust,
  recalculateTrust,
  recalculateMany,
};
