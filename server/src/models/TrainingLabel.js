const mongoose = require('mongoose');

const trainingLabelSchema = new mongoose.Schema({
  module: {
    type: String,
    enum: ['ato', 'scam_receiver', 'collusion'],
    required: true,
  },
  features: {
    type: mongoose.Schema.Types.Mixed,
    required: true,
  },
  label: {
    type: Number,
    enum: [0, 1],
    required: true,
  },
  source: {
    type: String,
    enum: ['simulated_demo'],
    default: 'simulated_demo',
    required: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

trainingLabelSchema.index({ module: 1, source: 1, createdAt: -1 });

module.exports = mongoose.model('TrainingLabel', trainingLabelSchema);
