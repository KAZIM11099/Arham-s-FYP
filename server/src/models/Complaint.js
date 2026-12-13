const mongoose = require('mongoose');

const complaintSchema = new mongoose.Schema({
  complainantId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  againstUserId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  transactionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Transaction',
    required: true,
  },
  reason: {
    type: String,
    enum: ['promise_not_kept', 'fraud_scam', 'wrong_amount', 'other'],
    required: true,
  },
  description: {
    type: String,
    required: true,
    trim: true,
    minlength: 10,
    maxlength: 500,
  },
  status: {
    type: String,
    enum: ['pending', 'resolved', 'rejected'],
    default: 'pending',
  },
  adminNote: {
    type: String,
    trim: true,
    maxlength: 2000,
  },
}, { timestamps: true });

complaintSchema.index({ againstUserId: 1, createdAt: -1 });
complaintSchema.index({ status: 1, createdAt: -1 });
complaintSchema.index({ transactionId: 1, complainantId: 1 }, { unique: true });

module.exports = mongoose.model('Complaint', complaintSchema);
