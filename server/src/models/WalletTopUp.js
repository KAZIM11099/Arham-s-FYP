const mongoose = require('mongoose');

const walletTopUpSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  amount: {
    type: Number,
    required: true,
    min: 100,
    max: 50000,
  },
  balanceAfter: {
    type: Number,
    required: true,
    min: 0,
  },
}, { timestamps: true });

walletTopUpSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('WalletTopUp', walletTopUpSchema);
