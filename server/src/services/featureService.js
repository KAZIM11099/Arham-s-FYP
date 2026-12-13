const Complaint = require('../models/Complaint');
const LoginLog = require('../models/LoginLog');
const Review = require('../models/Review');
const Transaction = require('../models/Transaction');
const fraudConfig = require('../config/fraudConfig');

const dayMs = 24 * 60 * 60 * 1000;

function getAccountAgeDays(user, now) {
  return Math.max(0, Math.floor((now.getTime() - user.createdAt.getTime()) / dayMs));
}

function calculateAmountZ(amount, historyAmounts) {
  if (historyAmounts.length < fraudConfig.minHistoryForZ) {
    const defaultAmountZ = amount <= fraudConfig.defaultAmountZ.limit
      ? fraudConfig.defaultAmountZ.below
      : fraudConfig.defaultAmountZ.above;
    return Math.max(-10, Math.min(10, defaultAmountZ));
  }

  const mean = historyAmounts.reduce((sum, value) => sum + value, 0) / historyAmounts.length;
  const variance = historyAmounts.reduce(
    (sum, value) => sum + ((value - mean) ** 2),
    0,
  ) / historyAmounts.length;
  const standardDeviation = Math.sqrt(variance);
  const denominator = Math.max(standardDeviation, 0.5 * mean, 1);
  return Math.max(-10, Math.min(10, (amount - mean) / denominator));
}

async function buildFeatures({ sender, receiver, amount, auth = {} }) {
  const now = new Date();
  const pairSince = new Date(now.getTime() - fraudConfig.windows.pairDays * dayMs);
  const loginSince = new Date(
    now.getTime() - fraudConfig.windows.failedLoginsHours * 60 * 60 * 1000,
  );
  const senderId = sender._id;
  const receiverId = receiver._id;
  const pairFilter = {
    createdAt: { $gte: pairSince },
    status: { $in: ['completed', 'approved'] },
    $or: [
      { senderId, receiverId },
      { senderId: receiverId, receiverId: senderId },
    ],
  };
  const tokenIssuedAt = Number(auth.iat) * 1000;
  const tokenAgeMs = now.getTime() - tokenIssuedAt;
  const isFreshToken = Number.isFinite(tokenIssuedAt)
    && tokenAgeMs >= 0
    && tokenAgeMs <= fraudConfig.windows.deviceFreshHours * 60 * 60 * 1000;

  const [
    completedSent,
    failedLogins,
    priorReceiverPayment,
    complaintCount,
    pairTxnCount,
    forwardFiveStarCount,
    reverseFiveStarCount,
    otherSenderIds,
  ] = await Promise.all([
    Transaction.find({ senderId, status: 'completed' }).select('amount').lean(),
    LoginLog.countDocuments({
      success: false,
      createdAt: { $gte: loginSince },
      $or: [
        { userId: senderId },
        { email: String(sender.email).toLowerCase() },
      ],
    }),
    Transaction.exists({
      senderId,
      receiverId,
      status: { $ne: 'rejected' },
    }),
    Complaint.countDocuments({
      againstUserId: receiverId,
      status: { $in: ['resolved', 'pending'] },
    }),
    Transaction.countDocuments(pairFilter),
    Review.countDocuments({
      reviewerId: senderId,
      revieweeId: receiverId,
      rating: 5,
      createdAt: { $gte: pairSince },
    }),
    Review.countDocuments({
      reviewerId: receiverId,
      revieweeId: senderId,
      rating: 5,
      createdAt: { $gte: pairSince },
    }),
    Transaction.distinct('senderId', {
      receiverId,
      senderId: { $ne: senderId },
      status: 'completed',
      createdAt: { $gte: pairSince },
    }),
  ]);

  const senderAgeDays = getAccountAgeDays(sender, now);
  const receiverAgeDays = getAccountAgeDays(receiver, now);
  const historyAmounts = completedSent.map((transaction) => transaction.amount);
  const historyCount = historyAmounts.length;
  const avgAmount = historyCount
    ? historyAmounts.reduce((sum, value) => sum + value, 0) / historyCount
    : null;
  const amountZ = calculateAmountZ(amount, historyAmounts);

  return {
    context: {
      avgAmount,
      amountRatio: avgAmount ? Number((amount / avgAmount).toFixed(1)) : null,
      historyCount,
    },
    common: {
      amount_z: amountZ,
    },
    ato: {
      device_changed: auth.isNewDevice === true && isFreshToken ? 1 : 0,
      failed_logins_24h: failedLogins,
      amount_z: amountZ,
      is_new_receiver: priorReceiverPayment ? 0 : 1,
    },
    scam_receiver: {
      receiver_complaints: complaintCount,
      receiver_trust: receiver.trustScore ?? 0,
      receiver_age_days: receiverAgeDays,
      amount_z: amountZ,
    },
    collusion: {
      pair_txn_count: pairTxnCount,
      both_accounts_new: (
        senderAgeDays < fraudConfig.windows.newAccountDays
        && receiverAgeDays < fraudConfig.windows.newAccountDays
      ) ? 1 : 0,
      reciprocal_5star_count: Math.min(forwardFiveStarCount, reverseFiveStarCount),
      receiver_other_senders_count: otherSenderIds.length,
    },
  };
}

module.exports = { buildFeatures, calculateAmountZ };
