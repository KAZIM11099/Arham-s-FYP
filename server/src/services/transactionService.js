const { randomInt } = require('node:crypto');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const ApiError = require('../utils/ApiError');
const fraudConfig = require('../config/fraudConfig');
const fraudService = require('./fraudService');
const trustService = require('./trustService');
const notificationService = require('./notificationService');
const { emitToAdmins } = require('../realtime/socket');
const logError = require('../utils/logError');

async function recalculateTrustSafely(userIds, reason) {
  try {
    await trustService.recalculateMany(userIds, reason);
  } catch (error) {
    logError('Trust recalculation failed after Transaction update', error);
  }
}

function clearOtp(transaction, resetAttempts = true) {
  transaction.otpCode = undefined;
  transaction.otpExpiresAt = undefined;
  if (resetAttempts) {
    transaction.otpAttempts = 0;
  }
}

async function createFraudNotification(transaction, type, title, message) {
  return notificationService.create({
    userId: transaction.senderId,
    type,
    title,
    message,
    transactionId: transaction._id,
  });
}

async function emitFlaggedTransaction(transaction, sender, receiver) {
  try {
    const participants = (sender && receiver)
      ? [sender, receiver]
      : await Promise.all([
        User.findById(transaction.senderId).select('name').lean(),
        User.findById(transaction.receiverId).select('name').lean(),
      ]);
    const [senderRecord, receiverRecord] = participants;
    emitToAdmins('admin:flagged', {
      transactionId: String(transaction._id),
      status: transaction.status,
      riskScore: transaction.riskScore,
      amount: transaction.amount,
      senderName: senderRecord?.name || 'Sender',
      receiverName: receiverRecord?.name || 'Receiver',
      topReason: String(transaction.reasons?.[0] || 'Flagged for review').slice(0, 160),
      createdAt: transaction.createdAt,
    });
  } catch (error) {
    logError('Could not prepare admin flag event', error);
  }
}

async function markRejected(transaction, reason, userIds) {
  transaction.status = 'rejected';
  transaction.reasons.push(reason);
  clearOtp(transaction);
  await transaction.save();
  await recalculateTrustSafely(userIds, 'transaction_failed');
}

async function performTransfer(transaction, options = {}) {
  const [sender, receiver] = await Promise.all([
    User.findOne({ _id: transaction.senderId, status: 'active' }),
    User.findOne({ _id: transaction.receiverId, status: 'active' }),
  ]);
  if (!sender || !receiver) {
    const reason = 'Sender or Receiver account is not active';
    await markRejected(transaction, 'Sender or Receiver account is not active', [
      transaction.senderId,
      transaction.receiverId,
    ]);
    throw new ApiError(400, reason, { transaction: transaction.toJSON() });
  }

  const debitedSender = await User.findOneAndUpdate(
    {
      _id: sender._id,
      status: 'active',
      walletBalance: { $gte: transaction.amount },
    },
    { $inc: { walletBalance: -transaction.amount } },
    { returnDocument: 'after' },
  );

  if (!debitedSender) {
    await markRejected(transaction, options.insufficientBalanceReason || 'Insufficient balance', [
      sender._id,
      receiver._id,
    ]);
    throw new ApiError(400, options.insufficientBalanceReason || 'Insufficient balance', {
      transaction: transaction.toJSON(),
    });
  }

  try {
    const creditedReceiver = await User.findOneAndUpdate(
      { _id: receiver._id, status: 'active' },
      { $inc: { walletBalance: transaction.amount } },
      { returnDocument: 'after' },
    );
    if (!creditedReceiver) {
      throw new ApiError(400, 'Receiver could not be credited');
    }
  } catch (creditError) {
    let refundedSender;
    let refundError;
    try {
      refundedSender = await User.findOneAndUpdate(
        { _id: sender._id },
        { $inc: { walletBalance: transaction.amount } },
        { returnDocument: 'after' },
      );
    } catch (error) {
      refundError = error;
    }

    transaction.status = 'rejected';
    transaction.reasons.push('Receiver credit failed');
    clearOtp(transaction);
    if (refundError || !refundedSender) {
      transaction.reasons.push('Sender refund failed');
    }
    await transaction.save();
    await recalculateTrustSafely(
      [sender._id, receiver._id],
      'transaction_failed',
    );

    if (refundError || !refundedSender) {
      if (refundError) {
        logError('Sender refund failed after Receiver credit failure', refundError);
      }
      throw new ApiError(500, 'Receiver credit failed and Sender refund could not be completed');
    }
    if (creditError instanceof ApiError) {
      throw creditError;
    }
    throw new ApiError(500, 'Receiver could not be credited; Sender was refunded');
  }

  transaction.status = 'completed';
  clearOtp(transaction);
  await transaction.save();
  await recalculateTrustSafely(
    [sender._id, receiver._id],
    'transaction_completed',
  );

  return {
    transaction,
    senderBalance: debitedSender.walletBalance,
  };
}

async function createTransaction(sender, { receiverId, amount, description }, auth = {}) {
  if (String(sender._id) === String(receiverId)) {
    throw new ApiError(400, 'You cannot send a Transaction to yourself');
  }

  const receiver = await User.findById(receiverId);
  if (!receiver || receiver.status !== 'active') {
    throw new ApiError(400, 'Receiver does not exist or is not active');
  }

  const currentSender = await User.findOne({ _id: sender._id, status: 'active' });
  if (!currentSender) {
    throw new ApiError(403, 'Your account is suspended');
  }
  if (currentSender.walletBalance < amount) {
    throw new ApiError(400, 'Insufficient balance');
  }

  const fraudResult = await fraudService.check({
    sender: currentSender,
    receiver,
    amount,
    auth,
  });
  const transaction = await Transaction.create({
    senderId: currentSender._id,
    receiverId: receiver._id,
    amount,
    description,
    status: 'pending',
    riskScore: fraudResult.riskScore,
    decision: fraudResult.decision,
    reasons: fraudResult.reasons,
    features: fraudResult.features,
  });

  if (fraudResult.decision === 'approve') {
    return performTransfer(transaction);
  }

  if (fraudResult.decision === 'otp') {
    transaction.status = 'awaiting_verification';
    transaction.otpCode = String(randomInt(100000, 1000000));
    transaction.otpExpiresAt = new Date(
      Date.now() + fraudConfig.otp.expiresMinutes * 60 * 1000,
    );
    transaction.otpAttempts = 0;
    await transaction.save();
    const result = {
      transaction,
      senderBalance: currentSender.walletBalance,
    };
    if (fraudConfig.otp.demoMode) {
      result.demoOtp = transaction.otpCode;
    }
    return result;
  }

  if (fraudResult.decision === 'hold') {
    transaction.status = 'on_hold';
    await transaction.save();
    await emitFlaggedTransaction(transaction, currentSender, receiver);
    await createFraudNotification(
      transaction,
      'fraud_hold',
      'Payment under review',
      'Your payment is under review',
    );
    await recalculateTrustSafely(
      [currentSender._id, receiver._id],
      'fraud_flagged',
    );
    return {
      transaction,
      senderBalance: currentSender.walletBalance,
    };
  }

  if (fraudResult.decision === 'block') {
    transaction.status = 'blocked';
    await transaction.save();
    await emitFlaggedTransaction(transaction, currentSender, receiver);
    await createFraudNotification(
      transaction,
      'fraud_block',
      'Payment blocked for your safety',
      'A payment was blocked for your safety. If this was not you, change your password.',
    );
    await recalculateTrustSafely(
      [currentSender._id, receiver._id],
      'fraud_flagged',
    );
    return {
      transaction,
      senderBalance: currentSender.walletBalance,
    };
  }

  throw new ApiError(500, 'Fraud service returned an unsupported decision');
}

async function blockOtpTransaction(transaction, reason) {
  const blockedTransaction = await Transaction.findOneAndUpdate(
    {
      _id: transaction._id,
      senderId: transaction.senderId,
      status: 'awaiting_verification',
    },
    {
      $set: { status: 'blocked', decision: 'block' },
      $push: { reasons: reason },
      $unset: { otpCode: 1, otpExpiresAt: 1 },
    },
    { returnDocument: 'after' },
  );
  if (!blockedTransaction) {
    throw new ApiError(400, 'This payment is no longer awaiting verification');
  }

  await emitFlaggedTransaction(blockedTransaction);
  await createFraudNotification(
    blockedTransaction,
    'fraud_block',
    'Payment blocked for your safety',
    'A payment was blocked for your safety. If this was not you, change your password.',
  );
  await recalculateTrustSafely(
    [blockedTransaction.senderId, blockedTransaction.receiverId],
    'fraud_flagged',
  );
  const sender = await User.findById(blockedTransaction.senderId).select('walletBalance');
  return {
    transaction: blockedTransaction,
    senderBalance: sender?.walletBalance,
  };
}

async function verifyOtp(transactionId, senderId, code) {
  const transaction = await Transaction.findById(transactionId).select('+otpCode');
  if (!transaction) {
    throw new ApiError(404, 'Transaction not found');
  }
  if (String(transaction.senderId) !== String(senderId)) {
    throw new ApiError(403, 'Only the Sender can verify this payment');
  }
  if (transaction.status !== 'awaiting_verification') {
    throw new ApiError(400, 'This payment is not awaiting verification');
  }

  if (!transaction.otpExpiresAt || transaction.otpExpiresAt.getTime() <= Date.now()) {
    return blockOtpTransaction(transaction, 'Verification code expired');
  }

  if (code !== transaction.otpCode) {
    const updatedTransaction = await Transaction.findOneAndUpdate(
      {
        _id: transaction._id,
        senderId: transaction.senderId,
        status: 'awaiting_verification',
        otpCode: transaction.otpCode,
        otpExpiresAt: { $gt: new Date() },
        otpAttempts: { $lt: fraudConfig.otp.maxAttempts },
      },
      { $inc: { otpAttempts: 1 } },
      { returnDocument: 'after' },
    );
    if (!updatedTransaction) {
      throw new ApiError(400, 'This payment is no longer awaiting verification');
    }

    if (updatedTransaction.otpAttempts >= fraudConfig.otp.maxAttempts) {
      return blockOtpTransaction(
        updatedTransaction,
        'Too many incorrect verification attempts',
      );
    }

    const attemptsLeft = fraudConfig.otp.maxAttempts - updatedTransaction.otpAttempts;
    throw new ApiError(400, 'Incorrect verification code', { attemptsLeft });
  }

  const claimedTransaction = await Transaction.findOneAndUpdate(
    {
      _id: transaction._id,
      senderId: transaction.senderId,
      status: 'awaiting_verification',
      otpCode: code,
      otpExpiresAt: { $gt: new Date() },
    },
    { $set: { status: 'pending' } },
    { returnDocument: 'after' },
  );
  if (!claimedTransaction) {
    throw new ApiError(400, 'This payment is no longer awaiting verification');
  }

  return performTransfer(claimedTransaction);
}

async function cancelTransaction(transactionId, senderId) {
  const transaction = await Transaction.findById(transactionId);
  if (!transaction) {
    throw new ApiError(404, 'Transaction not found');
  }
  if (String(transaction.senderId) !== String(senderId)) {
    throw new ApiError(403, 'Only the Sender can cancel this payment');
  }
  if (transaction.status !== 'awaiting_verification') {
    throw new ApiError(400, 'Only a payment awaiting verification can be cancelled');
  }

  const cancelledTransaction = await Transaction.findOneAndUpdate(
    {
      _id: transaction._id,
      senderId,
      status: 'awaiting_verification',
    },
    {
      $set: { status: 'rejected', otpAttempts: 0 },
      $push: { reasons: 'Cancelled by sender' },
      $unset: { otpCode: 1, otpExpiresAt: 1 },
    },
    { returnDocument: 'after' },
  );
  if (!cancelledTransaction) {
    throw new ApiError(400, 'Only a payment awaiting verification can be cancelled');
  }

  await recalculateTrustSafely(
    [cancelledTransaction.senderId, cancelledTransaction.receiverId],
    'transaction_failed',
  );
  const currentSender = await User.findById(senderId).select('walletBalance');
  return {
    transaction: cancelledTransaction,
    senderBalance: currentSender?.walletBalance,
  };
}

async function getTransactionById(id) {
  return Transaction.findById(id)
    .select('-otpCode')
    .populate('senderId', 'name trustScore')
    .populate('receiverId', 'name trustScore');
}

module.exports = {
  createTransaction,
  performTransfer,
  verifyOtp,
  cancelTransaction,
  getTransactionById,
};
