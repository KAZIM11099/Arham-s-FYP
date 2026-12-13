const asyncHandler = require('../utils/asyncHandler');
const sendResponse = require('../utils/sendResponse');
const reviewService = require('../services/reviewService');

const createReview = asyncHandler(async (req, res) => {
  const review = await reviewService.createReview({
    reviewerId: req.user._id,
    ...req.body,
  });
  return sendResponse(res, 201, 'Review submitted successfully', review);
});

const getUserReviews = asyncHandler(async (req, res) => {
  const { page, limit } = req.validatedQuery;
  const result = await reviewService.getReceivedReviews(req.params.id, page, limit);
  return sendResponse(res, 200, 'Reviews retrieved successfully', result);
});

const getMyReviews = asyncHandler(async (req, res) => {
  const { page, limit } = req.validatedQuery;
  const result = await reviewService.getMyReviews(req.user._id, page, limit);
  return sendResponse(res, 200, 'Your Reviews retrieved successfully', result);
});

module.exports = {
  createReview,
  getUserReviews,
  getMyReviews,
};
