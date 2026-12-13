const mongoose = require('mongoose');
const reviewConfig = require('../config/reviewConfig');

const reviewSchema = new mongoose.Schema({
  transactionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Transaction',
    required: true,
  },
  reviewerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  revieweeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  rating: {
    type: Number,
    required: true,
    min: 1,
    max: 5,
    validate: Number.isInteger,
  },
  comment: {
    type: String,
    trim: true,
    maxlength: reviewConfig.commentMaxLength,
  },
  isFlagged: {
    type: Boolean,
    default: false,
  },
  weight: {
    type: Number,
    min: 0,
    default: 1,
  },
  flagReasons: {
    type: [String],
    default: [],
  },
}, { timestamps: true });

reviewSchema.index({ transactionId: 1, reviewerId: 1 }, { unique: true });
reviewSchema.index({ revieweeId: 1, createdAt: -1 });

module.exports = mongoose.model('Review', reviewSchema);
