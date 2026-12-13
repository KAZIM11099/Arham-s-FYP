const WalletTopUp = require('../models/WalletTopUp');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const sendResponse = require('../utils/sendResponse');

const getWallet = asyncHandler(async (req, res) => (
  sendResponse(res, 200, 'Wallet retrieved successfully', {
    walletBalance: req.user.walletBalance,
  })
));

const topUpWallet = asyncHandler(async (req, res) => {
  const updatedUser = await User.findOneAndUpdate(
    { _id: req.user._id, status: 'active' },
    { $inc: { walletBalance: req.body.amount } },
    { returnDocument: 'after' },
  );

  if (!updatedUser) {
    throw new ApiError(403, 'Your account is suspended');
  }

  await WalletTopUp.create({
    userId: updatedUser._id,
    amount: req.body.amount,
    balanceAfter: updatedUser.walletBalance,
  });

  return sendResponse(res, 201, 'Wallet topped up successfully', {
    walletBalance: updatedUser.walletBalance,
  });
});

const getTopUps = asyncHandler(async (req, res) => {
  const { page, limit } = req.validatedQuery;
  const filter = { userId: req.user._id };
  const [topUps, total] = await Promise.all([
    WalletTopUp.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    WalletTopUp.countDocuments(filter),
  ]);

  return sendResponse(res, 200, 'Wallet top-ups retrieved successfully', {
    topUps,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
});

module.exports = { getWallet, topUpWallet, getTopUps };
