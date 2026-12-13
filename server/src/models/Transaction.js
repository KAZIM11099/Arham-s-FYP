const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema({
  senderId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  receiverId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  amount: {
    type: Number,
    required: true,
    min: 0.01,
  },
  description: {
    type: String,
    trim: true,
    maxlength: 500,
  },
  status: {
    type: String,
    enum: ['pending', 'awaiting_verification', 'on_hold', 'approved', 'completed', 'rejected', 'blocked'],
    default: 'pending',
  },
  riskScore: {
    type: Number,
    min: 0,
    max: 1,
    default: 0,
  },
  decision: {
    type: String,
    enum: ['approve', 'otp', 'hold', 'block'],
  },
  reasons: {
    type: [String],
    default: [],
  },
  features: {
    type: mongoose.Schema.Types.Mixed,
    default: () => ({}),
  },
  otpCode: {
    type: String,
    select: false,
  },
  otpExpiresAt: Date,
  otpAttempts: {
    type: Number,
    min: 0,
    default: 0,
  },
  adminDecision: {
    action: {
      type: String,
      enum: ['approve', 'reject'],
    },
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    note: {
      type: String,
      maxlength: 300,
    },
    fraudType: {
      type: String,
      enum: ['ato', 'scam_receiver', 'collusion', 'unsure'],
    },
    source: {
      type: String,
      default: 'admin',
    },
    decidedAt: Date,
  },
}, {
  timestamps: true,
  toJSON: {
    transform(doc, result) {
      delete result.otpCode;
      delete result.otpExpiresAt;
      delete result.otpAttempts;
      return result;
    },
  },
});

transactionSchema.index({ senderId: 1, createdAt: -1 });
transactionSchema.index({ receiverId: 1, createdAt: -1 });

module.exports = mongoose.model('Transaction', transactionSchema);
