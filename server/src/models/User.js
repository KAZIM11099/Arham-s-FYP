const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 50,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  passwordHash: {
    type: String,
    required: true,
    select: false,
  },
  phone: {
    type: String,
    trim: true,
    maxlength: 30,
  },
  role: {
    type: String,
    enum: ['user', 'admin'],
    default: 'user',
  },
  walletBalance: {
    type: Number,
    min: 0,
    default: 10000,
  },
  trustScore: {
    type: Number,
    min: 0,
    max: 100,
    default: 50,
  },
  status: {
    type: String,
    enum: ['active', 'suspended'],
    default: 'active',
  },
  sessionVersion: {
    type: Number,
    default: 0,
    select: false,
  },
  suspendedReason: {
    type: String,
    trim: true,
    maxlength: 200,
  },
  suspendedAt: Date,
}, {
  timestamps: true,
  toJSON: {
    transform(doc, result) {
      delete result.passwordHash;
      delete result.sessionVersion;
      delete result.__v;
      return result;
    },
  },
});

module.exports = mongoose.model('User', userSchema);
