const mongoose = require('mongoose');
const Complaint = require('../models/Complaint');
const Review = require('../models/Review');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const reviewConfig = require('../config/reviewConfig');
const ApiError = require('../utils/ApiError');
const trustService = require('./trustService');
const logError = require('../utils/logError');

const reciprocalFlagReason = 'Reciprocal 5-star reviews between the same two accounts';

function normalizeComment(comment) {
  return comment.trim().toLowerCase().replace(/\s+/g, ' ');
}

function toUserReview(review) {
  return {
    _id: review._id,
    transactionId: review.transactionId,
    reviewerId: review.reviewerId,
    revieweeId: review.revieweeId,
    rating: review.rating,
    comment: review.comment,
    createdAt: review.createdAt,
  };
}

function paginationInfo(page, limit, total) {
  return {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };
}

async function createReview({ reviewerId, transactionId, rating, comment }) {
  const transaction = await Transaction.findById(transactionId)
    .select('senderId receiverId status');
  if (!transaction) {
    throw new ApiError(404, 'Transaction not found');
  }

  const senderId = String(transaction.senderId);
  const receiverId = String(transaction.receiverId);
  const reviewer = String(reviewerId);
  const isSender = reviewer === senderId;
  const isReceiver = reviewer === receiverId;
  if (!isSender && !isReceiver) {
    throw new ApiError(403, 'You can only review a Transaction you took part in');
  }
  if (transaction.status !== 'completed') {
    throw new ApiError(400, 'You can only review a completed Transaction');
  }

  const revieweeId = isSender ? transaction.receiverId : transaction.senderId;
  if (reviewer === String(revieweeId)) {
    throw new ApiError(400, 'You cannot review yourself');
  }

  const existingReview = await Review.exists({ transactionId, reviewerId });
  if (existingReview) {
    throw new ApiError(409, 'You have already reviewed this Transaction');
  }

  const burstSince = new Date(Date.now() - reviewConfig.burstWindowMinutes * 60 * 1000);
  const recentReviewCount = await Review.countDocuments({
    reviewerId,
    createdAt: { $gte: burstSince },
  });
  if (recentReviewCount >= reviewConfig.burstMaxReviews) {
    throw new ApiError(429, 'You are posting reviews too quickly. Please try again later.');
  }

  const cleanComment = comment?.trim();
  if (
    cleanComment
    && cleanComment.length >= reviewConfig.minCommentLengthForDuplicateCheck
  ) {
    const duplicateSince = new Date(
      Date.now() - reviewConfig.duplicateWindowDays * 24 * 60 * 60 * 1000,
    );
    const previousComments = await Review.find({
      reviewerId,
      createdAt: { $gte: duplicateSince },
    }).select('comment').lean();
    const normalizedComment = normalizeComment(cleanComment);
    const hasDuplicate = previousComments.some((review) => (
      review.comment && normalizeComment(review.comment) === normalizedComment
    ));
    if (hasDuplicate) {
      throw new ApiError(400, 'This looks like a copy of a review you already wrote.');
    }
  }

  let review;
  try {
    review = await Review.create({
      transactionId,
      reviewerId,
      revieweeId,
      rating,
      comment: cleanComment,
    });
  } catch (error) {
    if (error.code === 11000) {
      throw new ApiError(409, 'You have already reviewed this Transaction');
    }
    throw error;
  }

  if (rating === 5) {
    const since = new Date(
      Date.now() - reviewConfig.reciprocalWindowDays * 24 * 60 * 60 * 1000,
    );
    const [forwardCount, reverseCount] = await Promise.all([
      Review.countDocuments({
        reviewerId,
        revieweeId,
        rating: 5,
        createdAt: { $gte: since },
      }),
      Review.countDocuments({
        reviewerId: revieweeId,
        revieweeId: reviewerId,
        rating: 5,
        createdAt: { $gte: since },
      }),
    ]);
    const reciprocalCount = Math.min(forwardCount, reverseCount);

    if (reciprocalCount >= reviewConfig.reciprocalFlagAt) {
      review.isFlagged = true;
      review.weight = reciprocalCount >= reviewConfig.reciprocalZeroAt ? 0 : 0.5;
      review.flagReasons.addToSet(reciprocalFlagReason);
      await review.save();
    }
  }

  try {
    await trustService.recalculateTrust(revieweeId, 'review_added');
  } catch (error) {
    logError(`Trust recalculation failed after review ${review.id}`, error);
  }

  return toUserReview(review);
}

async function getReceivedReviews(userId, page, limit) {
  const revieweeId = new mongoose.Types.ObjectId(userId);
  const userExists = await User.exists({ _id: revieweeId });
  if (!userExists) {
    throw new ApiError(404, 'User not found');
  }

  const filter = { revieweeId, weight: { $gt: 0 } };
  const [reviews, total, summary] = await Promise.all([
    Review.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select('rating comment createdAt reviewerId')
      .populate('reviewerId', 'name')
      .lean(),
    Review.countDocuments(filter),
    Review.aggregate([
      { $match: filter },
      {
        $group: {
          _id: null,
          averageRating: { $avg: '$rating' },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  return {
    items: reviews.map((review) => ({
      _id: review._id,
      rating: review.rating,
      comment: review.comment || '',
      createdAt: review.createdAt,
      reviewerName: review.reviewerId?.name || 'Unknown user',
    })),
    summary: {
      averageRating: summary.length ? Number(summary[0].averageRating.toFixed(1)) : 0,
      count: summary[0]?.count || 0,
    },
    pagination: paginationInfo(page, limit, total),
  };
}

async function getMyReviews(reviewerId, page, limit) {
  const filter = { reviewerId };
  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select('transactionId revieweeId rating comment createdAt')
      .populate('revieweeId', 'name')
      .lean(),
    Review.countDocuments(filter),
  ]);

  return {
    items: reviews.map((review) => ({
      _id: review._id,
      transactionId: review.transactionId,
      revieweeName: review.revieweeId?.name || 'Unknown user',
      rating: review.rating,
      comment: review.comment || '',
      createdAt: review.createdAt,
    })),
    pagination: paginationInfo(page, limit, total),
  };
}

module.exports = {
  createReview,
  getReceivedReviews,
  getMyReviews,
};
