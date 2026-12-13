const Transaction = require('../models/Transaction');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const sendResponse = require('../utils/sendResponse');
const transactionService = require('../services/transactionService');
const Review = require('../models/Review');
const Complaint = require('../models/Complaint');

const createTransaction = asyncHandler(async (req, res) => {
  const result = await transactionService.createTransaction(req.user, req.body, req.auth);
  return sendResponse(res, 201, 'Transaction processed successfully', result);
});

const verifyTransactionOtp = asyncHandler(async (req, res) => {
  const result = await transactionService.verifyOtp(
    req.params.id,
    req.user._id,
    req.body.code,
  );
  return sendResponse(res, 200, 'Payment verification processed', result);
});

const cancelTransaction = asyncHandler(async (req, res) => {
  const result = await transactionService.cancelTransaction(req.params.id, req.user._id);
  return sendResponse(res, 200, 'Payment cancelled', result);
});

const getTransactions = asyncHandler(async (req, res) => {
  const { type, status, from, to, page, limit } = req.validatedQuery;
  const userId = req.user._id;
  const filter = {};

  if (type === 'sent') {
    filter.senderId = userId;
  } else if (type === 'received') {
    filter.receiverId = userId;
  } else {
    filter.$or = [{ senderId: userId }, { receiverId: userId }];
  }

  if (status) {
    filter.status = status;
  }
  if (from || to) {
    filter.createdAt = {};
    if (from) {
      filter.createdAt.$gte = from;
    }
    if (to) {
      filter.createdAt.$lte = to;
    }
  }

  const [transactions, total] = await Promise.all([
    Transaction.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('senderId', 'name trustScore')
      .populate('receiverId', 'name trustScore'),
    Transaction.countDocuments(filter),
  ]);

  const items = transactions.map((transaction) => {
    const sent = String(transaction.senderId._id) === String(userId);
    return {
      ...transaction.toJSON(),
      direction: sent ? 'sent' : 'received',
    };
  });

  return sendResponse(res, 200, 'Transactions retrieved successfully', {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
});

const getTransaction = asyncHandler(async (req, res) => {
  const transaction = await transactionService.getTransactionById(req.params.id);
  if (!transaction) {
    throw new ApiError(404, 'Transaction not found');
  }

  const isParticipant = [transaction.senderId._id, transaction.receiverId._id]
    .some((participantId) => String(participantId) === String(req.user._id));
  if (!isParticipant && req.user.role !== 'admin') {
    throw new ApiError(403, 'You do not have permission to view this Transaction');
  }

  const [review, complaint] = await Promise.all([
    Review.findOne({
      transactionId: transaction._id,
      reviewerId: req.user._id,
    }).select('rating comment createdAt'),
    Complaint.findOne({
      transactionId: transaction._id,
      complainantId: req.user._id,
    }).select('reason status adminNote'),
  ]);
  const transactionData = transaction.toJSON();

  return sendResponse(res, 200, 'Transaction retrieved successfully', {
    ...transactionData,
    myReview: review
      ? {
        rating: review.rating,
        comment: review.comment || '',
        createdAt: review.createdAt,
      }
      : null,
    myComplaint: complaint
      ? {
        reason: complaint.reason,
        status: complaint.status,
        ...(complaint.status === 'pending' || !complaint.adminNote
          ? {}
          : { adminNote: complaint.adminNote }),
      }
      : null,
  });
});

module.exports = {
  createTransaction,
  verifyTransactionOtp,
  cancelTransaction,
  getTransactions,
  getTransaction,
};
