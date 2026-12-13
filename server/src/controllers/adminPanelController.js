const Complaint = require('../models/Complaint');
const LoginLog = require('../models/LoginLog');
const Review = require('../models/Review');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const fraudConfig = require('../config/fraudConfig');
const aiClient = require('../services/aiClient');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const sendResponse = require('../utils/sendResponse');
const getTrustLevel = require('../utils/trustLevel');
const transactionService = require('../services/transactionService');
const trustService = require('../services/trustService');
const notificationService = require('../services/notificationService');
const { emitToAdmins, disconnectUser } = require('../realtime/socket');
const logError = require('../utils/logError');

const riskModules = ['ato', 'scam_receiver', 'collusion'];

function paginationData(page, limit, total) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function highestRiskModule(risks) {
  if (!risks || typeof risks !== 'object') return 'unknown';
  const present = riskModules.filter((module) => Number.isFinite(risks[module]));
  if (!present.length) return 'unknown';
  return present.reduce((highest, module) => (
    risks[module] > risks[highest] ? module : highest
  ), present[0]);
}

function getPublicAiUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return 'Configured';
  }
}

const getStats = asyncHandler(async (req, res) => {
  const [
    totalUsers,
    activeUsers,
    suspendedUsers,
    transactionGroups,
    totalTransactions,
    onHold,
    blocked,
    adminDecisions,
    totalVolumeRow,
    pendingComplaints,
    flaggedReviews,
  ] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ status: 'active' }),
    User.countDocuments({ status: 'suspended' }),
    Transaction.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Transaction.countDocuments(),
    Transaction.countDocuments({ status: 'on_hold' }),
    Transaction.countDocuments({ status: 'blocked' }),
    Transaction.countDocuments({ 'adminDecision.action': { $exists: true } }),
    Transaction.aggregate([
      { $match: { status: 'completed' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    Complaint.countDocuments({ status: 'pending' }),
    Review.countDocuments({ isFlagged: true }),
  ]);
  const statuses = Object.fromEntries(transactionGroups.map((group) => [group._id, group.count]));
  // Fraud rate counts current holds, blocks, and already-decided held Transactions once.
  const fraudCount = onHold + blocked + adminDecisions;

  return sendResponse(res, 200, 'Admin statistics retrieved successfully', {
    users: { total: totalUsers, active: activeUsers, suspended: suspendedUsers },
    transactions: {
      total: totalTransactions,
      completed: statuses.completed || 0,
      onHold,
      blocked,
      awaitingVerification: statuses.awaiting_verification || 0,
      rejected: statuses.rejected || 0,
    },
    fraudRate: totalTransactions ? Math.round((fraudCount / totalTransactions) * 1000) / 10 : 0,
    totalVolume: totalVolumeRow[0]?.total || 0,
    pendingComplaints,
    flaggedReviews,
  });
});

const getCharts = asyncHandler(async (req, res) => {
  const { days } = req.validatedQuery;
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - days + 1);
  const [dailyRows, decisionRows, userRows, flaggedTransactions] = await Promise.all([
    Transaction.aggregate([
      { $match: { createdAt: { $gte: start } } },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' },
          },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          flagged: {
            $sum: {
              $cond: [{ $in: ['$status', ['on_hold', 'blocked']] }, 1, 0],
            },
          },
        },
      },
    ]),
    Transaction.aggregate([
      { $match: { decision: { $in: ['approve', 'otp', 'hold', 'block'] } } },
      { $group: { _id: '$decision', count: { $sum: 1 } } },
    ]),
    User.aggregate([
      {
        $group: {
          _id: {
            $switch: {
              branches: [
                { case: { $gte: ['$trustScore', 80] }, then: 'Highly Trusted' },
                { case: { $gte: ['$trustScore', 60] }, then: 'Trusted' },
                { case: { $gte: ['$trustScore', 40] }, then: 'Caution' },
              ],
              default: 'Risky',
            },
          },
          count: { $sum: 1 },
        },
      },
    ]),
    Transaction.find({ decision: { $in: ['hold', 'block'] } })
      .select('features.moduleRisks')
      .lean(),
  ]);
  const dailyMap = new Map(dailyRows.map((row) => [row._id, row]));
  const perDay = Array.from({ length: days }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + index);
    const label = date.toISOString().slice(0, 10);
    const row = dailyMap.get(label);
    return { date: label, completed: row?.completed || 0, flagged: row?.flagged || 0 };
  });
  const countMap = (rows) => Object.fromEntries(rows.map((row) => [row._id, row.count]));
  const decisions = countMap(decisionRows);
  const trustLevels = countMap(userRows);
  const flagsByFraudType = { ato: 0, scam_receiver: 0, collusion: 0, unknown: 0 };
  flaggedTransactions.forEach((transaction) => {
    flagsByFraudType[highestRiskModule(transaction.features?.moduleRisks)] += 1;
  });

  return sendResponse(res, 200, 'Admin chart data retrieved successfully', {
    perDay,
    decisions: {
      approve: decisions.approve || 0,
      otp: decisions.otp || 0,
      hold: decisions.hold || 0,
      block: decisions.block || 0,
    },
    trustLevels: {
      'Highly Trusted': trustLevels['Highly Trusted'] || 0,
      Trusted: trustLevels.Trusted || 0,
      Caution: trustLevels.Caution || 0,
      Risky: trustLevels.Risky || 0,
    },
    flagsByFraudType,
  });
});

const listTransactions = asyncHandler(async (req, res) => {
  const { status, decision, q, page, limit } = req.validatedQuery;
  const filter = {};
  if (status) filter.status = status;
  if (decision) filter.decision = decision;
  if (q) {
    const matchingUsers = await User.find({
      name: { $regex: escapeRegex(q), $options: 'i' },
    }).select('_id').lean();
    const ids = matchingUsers.map((user) => user._id);
    filter.$or = [{ senderId: { $in: ids } }, { receiverId: { $in: ids } }];
  }
  const [items, total] = await Promise.all([
    Transaction.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select('-otpCode -otpExpiresAt -otpAttempts')
      .populate('senderId', 'name trustScore')
      .populate('receiverId', 'name trustScore')
      .lean(),
    Transaction.countDocuments(filter),
  ]);
  return sendResponse(res, 200, 'Transactions retrieved successfully', {
    items,
    pagination: paginationData(page, limit, total),
  });
});

const getTransactionDetails = asyncHandler(async (req, res) => {
  const transaction = await Transaction.findById(req.params.id)
    .select('-otpCode -otpExpiresAt -otpAttempts')
    .lean();
  if (!transaction) throw new ApiError(404, 'Transaction not found');
  const [senderRecord, receiver] = await Promise.all([
    User.findById(transaction.senderId)
      .select('name email trustScore createdAt status')
      .lean(),
    User.findById(transaction.receiverId)
      .select('name trustScore createdAt status')
      .lean(),
  ]);
  if (!senderRecord || !receiver) throw new ApiError(404, 'Transaction participants not found');
  const [logins, pairHistory] = await Promise.all([
    LoginLog.find({
      $or: [
        { userId: transaction.senderId },
        { email: senderRecord.email },
      ],
    })
      .sort({ createdAt: -1 })
      .limit(10)
      .select('success ip deviceId isNewDevice createdAt')
      .lean(),
    Transaction.find({
      $or: [
        { senderId: transaction.senderId, receiverId: transaction.receiverId },
        { senderId: transaction.receiverId, receiverId: transaction.senderId },
      ],
    })
      .sort({ createdAt: -1 })
      .limit(10)
      .select('-otpCode -otpExpiresAt -otpAttempts')
      .populate('senderId', 'name')
      .populate('receiverId', 'name')
      .lean(),
  ]);
  const sender = {
    _id: senderRecord._id,
    name: senderRecord.name,
    trustScore: senderRecord.trustScore,
    trustLevel: getTrustLevel(senderRecord.trustScore),
    createdAt: senderRecord.createdAt,
    status: senderRecord.status,
  };
  const receiverSummary = {
    ...receiver,
    trustLevel: getTrustLevel(receiver.trustScore),
  };
  return sendResponse(res, 200, 'Transaction details retrieved successfully', {
    transaction,
    sender,
    receiver: receiverSummary,
    reasons: transaction.reasons || [],
    features: transaction.features || {},
    loginAttempts: logins,
    pairHistory,
    ...(transaction.adminDecision ? { adminDecision: transaction.adminDecision } : {}),
  });
});

const decideTransaction = asyncHandler(async (req, res) => {
  const { action, note, fraudType } = req.body;
  const nextStatus = action === 'approve' ? 'approved' : 'rejected';
  const update = {
    $set: {
      status: nextStatus,
      adminDecision: {
        action,
        adminId: req.user._id,
        source: 'admin',
        ...(action === 'reject' && fraudType ? { fraudType } : {}),
        ...(note ? { note } : {}),
        decidedAt: new Date(),
      },
    },
  };
  if (action === 'reject') update.$push = { reasons: 'Rejected by admin' };
  const transaction = await Transaction.findOneAndUpdate(
    { _id: req.params.id, status: 'on_hold' },
    update,
    { returnDocument: 'after', runValidators: true },
  );
  if (!transaction) {
    const exists = await Transaction.exists({ _id: req.params.id });
    if (!exists) throw new ApiError(404, 'Transaction not found');
    throw new ApiError(409, 'This transaction was already handled');
  }

  let outcomeMessage;
  let statusCode = 200;
  let transferError;
  if (action === 'approve') {
    try {
      await transactionService.performTransfer(transaction, {
        insufficientBalanceReason: 'Insufficient balance at approval time',
      });
      outcomeMessage = 'Your held payment was approved and completed.';
    } catch (error) {
      if (transaction.status !== 'rejected') throw error;
      transferError = error;
      statusCode = 400;
      outcomeMessage = 'Your held payment could not be completed and was rejected.';
    }
  } else {
    outcomeMessage = 'Your held payment was rejected by an admin.';
  }

  emitToAdmins('admin:transaction-updated', {
    transactionId: String(transaction._id),
    status: transaction.status,
  });

  const noteText = note ? ` Admin note: ${note}` : '';
  await notificationService.create({
    userId: transaction.senderId,
    type: 'info',
    title: action === 'approve' && !transferError ? 'Payment approved' : 'Payment rejected',
    message: `${outcomeMessage}${noteText}`,
    transactionId: transaction._id,
  });
  try {
    await trustService.recalculateMany(
      [transaction.senderId, transaction.receiverId],
      'admin_decision',
    );
  } catch (error) {
    logError('Trust recalculation failed after admin Transaction decision', error);
  }

  const result = {
    transaction: transaction.toJSON(),
    ...(transferError ? { error: transferError.message } : {}),
  };
  return sendResponse(
    res,
    statusCode,
    transferError ? 'Transaction could not be approved' : 'Transaction decision saved',
    result,
  );
});

const listUsers = asyncHandler(async (req, res) => {
  const { q, status, role, page, limit } = req.validatedQuery;
  const filter = {};
  if (status) filter.status = status;
  if (role) filter.role = role;
  if (q) {
    const expression = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ name: expression }, { email: expression }];
  }
  const [items, total] = await Promise.all([
    User.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select('name email role status trustScore walletBalance createdAt')
      .lean(),
    User.countDocuments(filter),
  ]);
  return sendResponse(res, 200, 'Users retrieved successfully', {
    items: items.map((user) => ({ ...user, trustLevel: getTrustLevel(user.trustScore) })),
    pagination: paginationData(page, limit, total),
  });
});

const getUserDetails = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id)
    .select('-passwordHash')
    .lean();
  if (!user) throw new ApiError(404, 'User not found');
  const [trust, sent, received, flaggedTransactions, complaintsAgainst, reviewsReceived, transactions, logins] = await Promise.all([
    trustService.computeTrust(user._id),
    Transaction.countDocuments({ senderId: user._id }),
    Transaction.countDocuments({ receiverId: user._id }),
    Transaction.countDocuments({
      $or: [{ senderId: user._id }, { receiverId: user._id }],
      decision: { $in: ['hold', 'block'] },
    }),
    Complaint.countDocuments({ againstUserId: user._id }),
    Review.countDocuments({ revieweeId: user._id }),
    Transaction.find({ $or: [{ senderId: user._id }, { receiverId: user._id }] })
      .sort({ createdAt: -1 })
      .limit(10)
      .select('-otpCode -otpExpiresAt -otpAttempts')
      .populate('senderId', 'name')
      .populate('receiverId', 'name')
      .lean(),
    LoginLog.find({
      $or: [
        { userId: user._id },
        { email: user.email },
      ],
    })
      .sort({ createdAt: -1 })
      .limit(10)
      .select('success ip deviceId isNewDevice createdAt')
      .lean(),
  ]);
  return sendResponse(res, 200, 'User details retrieved successfully', {
    user: {
      ...user,
      trustScore: trust.finalScore,
      trustLevel: trust.level,
    },
    trust,
    counts: { sent, received, flaggedTransactions, complaintsAgainst, reviewsReceived },
    transactions,
    loginAttempts: logins,
  });
});

const updateUserStatus = asyncHandler(async (req, res) => {
  const { status, reason } = req.body;
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(404, 'User not found');
  if (status === 'suspended' && String(user._id) === String(req.user._id)) {
    throw new ApiError(403, 'You cannot suspend your own account');
  }
  if (status === 'suspended' && user.role === 'admin') {
    throw new ApiError(403, 'An admin cannot suspend another admin');
  }
  user.status = status;
  if (status === 'suspended') {
    user.suspendedReason = reason;
    user.suspendedAt = new Date();
  } else {
    user.suspendedReason = undefined;
    user.suspendedAt = undefined;
  }
  await user.save();
  if (status === 'suspended') disconnectUser(user._id);
  return sendResponse(res, 200, 'User status updated successfully', user);
});

const getBadges = asyncHandler(async (req, res) => {
  const [onHold, pendingComplaints] = await Promise.all([
    Transaction.countDocuments({ status: 'on_hold' }),
    Complaint.countDocuments({ status: 'pending' }),
  ]);
  return sendResponse(res, 200, 'Admin badges retrieved successfully', {
    onHold,
    pendingComplaints,
  });
});

const getFraudConfig = asyncHandler(async (req, res) => {
  const [health, modelMetrics] = await Promise.all([
    aiClient.getHealth(),
    aiClient.getMetrics(),
  ]);
  return sendResponse(
    res,
    200,
    'Fraud configuration retrieved successfully',
    {
      thresholds: fraudConfig.thresholds,
      rules: fraudConfig.rules,
      fraudPolicy: {
        aiAloneCap: fraudConfig.ai.aiAloneCap,
        ruleAgreementRisk: fraudConfig.ai.ruleAgreementRisk,
        description: 'AI alone can send a payment to admin review, but a block requires the rules to agree.',
      },
      ai: {
        enabled: fraudConfig.ai.enabled,
        url: getPublicAiUrl(fraudConfig.ai.url),
        reachable: Boolean(health?.loaded && health.status === 'ok'),
        modelVersion: health?.model_version || modelMetrics?.model_version || null,
        trainedAt: health?.trained_at || modelMetrics?.trained_at || null,
      },
      modelMetrics,
    },
  );
});

module.exports = {
  getStats,
  getCharts,
  listTransactions,
  getTransactionDetails,
  decideTransaction,
  listUsers,
  getUserDetails,
  updateUserStatus,
  getBadges,
  getFraudConfig,
};
