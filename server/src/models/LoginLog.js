const mongoose = require('mongoose');

const loginLogSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  email: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
  },
  success: {
    type: Boolean,
    required: true,
  },
  ip: String,
  deviceId: {
    type: String,
    required: true,
  },
  userAgent: String,
  isNewDevice: {
    type: Boolean,
    default: false,
  },
}, { timestamps: true });

loginLogSchema.index({ userId: 1, createdAt: -1 });
loginLogSchema.index({ email: 1, createdAt: -1 });

module.exports = mongoose.model('LoginLog', loginLogSchema);
