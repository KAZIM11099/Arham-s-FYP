const { z } = require('zod');
const labelService = require('../services/labelService');
const aiAdminClient = require('../services/aiAdminClient');
const ModelEvent = require('../models/ModelEvent');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const sendResponse = require('../utils/sendResponse');

const MODULES = ['ato', 'scam_receiver', 'collusion'];
const retrainBodySchema = z.object({ includeSimulated: z.boolean() });

function labelReadiness(summary) {
  const minimum = Number.parseInt(process.env.RETRAIN_MIN_LABELS || '20', 10);
  const perClassMinimum = Number.parseInt(process.env.RETRAIN_MIN_PER_CLASS || '5', 10);
  const modules = {};
  MODULES.forEach((module) => {
    const admin = summary[module].admin;
    const fraudMissing = Math.max(0, perClassMinimum - admin.fraud);
    const genuineMissing = Math.max(0, perClassMinimum - admin.genuine);
    modules[module] = {
      eligibleAdminLabels: admin.total >= minimum
        && admin.fraud >= perClassMinimum
        && admin.genuine >= perClassMinimum,
      missing: {
        total: Math.max(0, minimum - admin.total),
        fraud: fraudMissing,
        genuine: genuineMissing,
      },
    };
  });
  return { minimum, perClassMinimum, modules };
}

const getLabels = asyncHandler(async (req, res) => {
  const summary = await labelService.getSummary();
  return sendResponse(res, 200, 'AI training label summary retrieved', {
    modules: summary,
    thresholds: labelReadiness(summary),
  });
});

const startRetrain = asyncHandler(async (req, res) => {
  const { includeSimulated } = retrainBodySchema.parse(req.body);
  const counts = await labelService.exportCsv({ includeSimulated });
  const started = await aiAdminClient.startRetrain();
  await ModelEvent.create({
    action: 'retrain',
    adminId: req.user._id,
    details: {
      jobId: started.job_id,
      includeSimulated,
      labelCounts: counts,
    },
  });
  return sendResponse(res, 202, 'Candidate retraining started', {
    job_id: started.job_id,
  });
});

const getRetrainStatus = asyncHandler(async (req, res) => {
  const status = await aiAdminClient.getRetrainStatus();
  return sendResponse(res, 200, 'Retraining status retrieved', status);
});

const getModels = asyncHandler(async (req, res) => {
  const models = await aiAdminClient.getModels();
  return sendResponse(res, 200, 'AI model versions retrieved', models);
});

const promote = asyncHandler(async (req, res) => {
  const result = await aiAdminClient.promote(req.body.version);
  await ModelEvent.create({
    action: 'promote',
    adminId: req.user._id,
    version: result.version,
    details: { previousVersion: result.previous_version },
  });
  return sendResponse(res, 200, 'Candidate model promoted', result);
});

const rollback = asyncHandler(async (req, res) => {
  const result = await aiAdminClient.rollback();
  await ModelEvent.create({
    action: 'rollback',
    adminId: req.user._id,
    version: result.version,
    details: { previousVersion: result.previous_version },
  });
  return sendResponse(res, 200, 'AI model rolled back', result);
});

const getEvents = asyncHandler(async (req, res) => {
  const events = await ModelEvent.find()
    .sort({ createdAt: -1 })
    .limit(20)
    .populate('adminId', 'name')
    .lean();
  return sendResponse(res, 200, 'AI model audit events retrieved', {
    items: events.map((event) => ({
      action: event.action,
      version: event.version,
      details: event.details,
      createdAt: event.createdAt,
      adminName: event.adminId?.name || 'Unknown admin',
    })),
  });
});

module.exports = {
  getLabels,
  startRetrain,
  getRetrainStatus,
  getModels,
  promote,
  rollback,
  getEvents,
};
