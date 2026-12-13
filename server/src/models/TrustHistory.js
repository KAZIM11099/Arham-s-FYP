const mongoose = require('mongoose');

const trustHistorySchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  score: {
    type: Number,
    required: true,
    min: 0,
    max: 100,
  },
  breakdown: {
    type: mongoose.Schema.Types.Mixed,
    default: () => ({}),
  },
}, { timestamps: true });

trustHistorySchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('TrustHistory', trustHistorySchema);
