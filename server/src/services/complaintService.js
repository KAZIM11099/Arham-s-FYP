const Complaint = require('../models/Complaint');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const trustService = require('./trustService');
const { emitToAdmins } = require('../realtime/socket');
const logError = require('../utils/logError');

async function createComplaint({ complainantId, transactionId, reason, description }) {
  const transaction = await Transaction.findById(transactionId)
    .select('senderId receiverId status');
  if (!transaction) {
    throw new ApiError(404, 'Transaction not found');
  }

  const senderId = String(transaction.senderId);
  const receiverId = String(transaction.receiverId);
  const complainant = String(complainantId);
  const isSender = complainant === senderId;
  const isReceiver = complainant === receiverId;
  if (!isSender && !isReceiver) {
    throw new ApiError(403, 'You can only report a Transaction you took part in');
  }
  if (transaction.status !== 'completed') {
    throw new ApiError(400, 'You can only report a completed Transaction');
  }

  const againstUserId = isSender ? transaction.receiverId : transaction.senderId;
  if (complainant === String(againstUserId)) {
    throw new ApiError(400, 'You cannot report yourself');
  }

  const existingComplaint = await Complaint.exists({ transactionId, complainantId });
  if (existingComplaint) {
    throw new ApiError(409, 'You have already reported this Transaction');
  }

  let complaint;
  try {
    complaint = await Complaint.create({
      transactionId,
      complainantId,
      againstUserId,
      reason,
      description: description.trim(),
      status: 'pending',
    });
  } catch (error) {
    if (error.code === 11000) {
      throw new ApiError(409, 'You have already reported this Transaction');
    }
    throw error;
  }

  try {
    const againstUser = await User.findById(againstUserId).select('name').lean();
    emitToAdmins('admin:complaint', {
      complaintId: String(complaint._id),
      againstName: againstUser?.name || 'User',
      reason: complaint.reason,
      createdAt: complaint.createdAt,
    });
  } catch (error) {
    logError('Could not prepare admin complaint event', error);
  }

  try {
    await trustService.recalculateTrust(againstUserId, 'complaint_filed');
  } catch (error) {
    logError(`Trust recalculation failed after complaint ${complaint.id}`, error);
  }

  return {
    _id: complaint._id,
    transactionId: complaint.transactionId,
    reason: complaint.reason,
    description: complaint.description,
    status: complaint.status,
    createdAt: complaint.createdAt,
  };
}

module.exports = { createComplaint };
