const mongoose = require('mongoose');

const modelEventSchema = new mongoose.Schema({
  action: {
    type: String,
    enum: ['retrain', 'promote', 'rollback'],
    required: true,
  },
  adminId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  version: {
    type: String,
    default: null,
  },
  details: {
    type: mongoose.Schema.Types.Mixed,
    default: () => ({}),
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

modelEventSchema.index({ createdAt: -1 });

module.exports = mongoose.model('ModelEvent', modelEventSchema);
