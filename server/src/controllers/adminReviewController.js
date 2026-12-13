const Review = require('../models/Review');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const sendResponse = require('../utils/sendResponse');
const trustService = require('../services/trustService');
const logError = require('../utils/logError');

const listReviews = asyncHandler(async (req, res) => {
  const { flagged, page, limit } = req.validatedQuery;
  const filter = flagged ? { isFlagged: true } : {};
  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select('transactionId reviewerId revieweeId rating comment isFlagged weight flagReasons createdAt')
      .populate('reviewerId', 'name')
      .populate('revieweeId', 'name')
      .lean(),
    Review.countDocuments(filter),
  ]);

  return sendResponse(res, 200, 'Reviews retrieved successfully', {
    items: reviews,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
});

const hideReview = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id);
  if (!review) {
    throw new ApiError(404, 'Review not found');
  }

  review.weight = 0;
  review.isFlagged = true;
  review.flagReasons.addToSet('Hidden by admin');
  await review.save();

  try {
    await trustService.recalculateTrust(review.revieweeId, 'review_hidden');
  } catch (error) {
    logError(`Trust recalculation failed after review ${review.id} was hidden`, error);
  }

  return sendResponse(res, 200, 'Review hidden successfully', review);
});

module.exports = {
  listReviews,
  hideReview,
};
