const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const TrainingLabel = require('../models/TrainingLabel');
const Transaction = require('../models/Transaction');

const MODULE_FEATURES = {
  ato: ['device_changed', 'failed_logins_24h', 'amount_z', 'is_new_receiver'],
  scam_receiver: [
    'receiver_complaints',
    'receiver_trust',
    'receiver_age_days',
    'amount_z',
  ],
  collusion: [
    'pair_txn_count',
    'both_accounts_new',
    'reciprocal_5star_count',
    'receiver_other_senders_count',
  ],
};

function isValidFeatureSet(module, features) {
  if (!features || typeof features !== 'object' || Array.isArray(features)) return false;
  return MODULE_FEATURES[module].every((name) => (
    typeof features[name] === 'number' && Number.isFinite(features[name])
  ));
}

function cleanFeatures(module, features) {
  const clean = {};
  MODULE_FEATURES[module].forEach((name) => {
    clean[name] = name === 'amount_z'
      ? Math.max(-10, Math.min(10, features[name]))
      : features[name];
  });
  return clean;
}

function dominantFraudModule(risks) {
  if (!risks || typeof risks !== 'object') return null;
  let highestModule = null;
  let highestRisk = 0.6;
  Object.keys(MODULE_FEATURES).forEach((module) => {
    const risk = risks[module];
    if (
      typeof risk === 'number'
      && Number.isFinite(risk)
      && risk >= 0.6
      && (highestModule === null || risk > highestRisk)
    ) {
      highestModule = module;
      highestRisk = risk;
    }
  });
  return highestModule;
}

function transactionLabels(transaction) {
  const decision = transaction.adminDecision;
  const featureVersion = transaction.features?.featureVersion;
  if (
    !decision?.action
    || typeof featureVersion !== 'number'
    || !Number.isFinite(featureVersion)
    || featureVersion < 2
  ) return [];

  const modules = [];
  if (decision.action === 'approve') {
    Object.keys(MODULE_FEATURES).forEach((module) => modules.push({ module, label: 0 }));
  } else if (decision.action === 'reject') {
    const fraudType = decision.fraudType;
    if (MODULE_FEATURES[fraudType]) {
      modules.push({ module: fraudType, label: 1 });
    } else {
      const module = dominantFraudModule(transaction.features?.moduleRisks);
      if (module) modules.push({ module, label: 1 });
    }
  }

  return modules.flatMap(({ module, label }) => {
    const features = transaction.features?.[module];
    if (!isValidFeatureSet(module, features)) return [];
    return [{
      module,
      features: cleanFeatures(module, features),
      label,
      source: decision.source || 'admin',
      decidedOn: decision.decidedAt || transaction.updatedAt || transaction.createdAt,
      id: transaction._id,
    }];
  });
}

function trainingLabels(rows) {
  return rows.flatMap((row) => {
    const { module } = row;
    if (!MODULE_FEATURES[module] || !isValidFeatureSet(module, row.features)) return [];
    return [{
      module,
      features: cleanFeatures(module, row.features),
      label: row.label,
      source: 'simulated_demo',
      decidedOn: row.createdAt,
      id: row._id,
    }];
  });
}

async function collectLabels({ includeSimulated = true } = {}) {
  const transactions = await Transaction.find({
    'adminDecision.action': { $in: ['approve', 'reject'] },
    'features.featureVersion': { $gte: 2 },
  })
    .select('_id features adminDecision createdAt updatedAt')
    .lean();
  const labels = transactions.flatMap(transactionLabels);

  if (includeSimulated) {
    const demoRows = await TrainingLabel.find({ source: 'simulated_demo' })
      .select('_id module features label createdAt')
      .lean();
    labels.push(...trainingLabels(demoRows));
  }
  return labels;
}

function emptyCounts() {
  return { fraud: 0, genuine: 0, total: 0 };
}

async function getSummary() {
  const labels = await collectLabels();
  const summary = Object.fromEntries(Object.keys(MODULE_FEATURES).map((module) => [
    module,
    { admin: emptyCounts(), simulated_demo: emptyCounts() },
  ]));
  labels.forEach(({ module, label, source }) => {
    const counts = summary[module][source];
    if (!counts) return;
    if (label === 1) counts.fraud += 1;
    else counts.genuine += 1;
    counts.total += 1;
  });
  return summary;
}

function csvCell(value) {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function makeReference(id) {
  const salt = process.env.LABEL_SALT;
  if (!salt) throw new Error('LABEL_SALT must be configured before exporting labels');
  return createHash('sha256')
    .update(`${String(id)}${salt}`)
    .digest('hex')
    .slice(0, 8);
}

async function exportCsv({ includeSimulated = false } = {}) {
  const labels = await collectLabels({ includeSimulated });
  const dataDirectory = process.env.AI_SERVICE_DATA_DIR
    || path.resolve(__dirname, '../../../ai-service/data');
  await fs.mkdir(dataDirectory, { recursive: true });

  const counts = Object.fromEntries(Object.keys(MODULE_FEATURES).map((module) => [
    module,
    { admin: emptyCounts(), simulated_demo: emptyCounts() },
  ]));

  for (const [module, featureNames] of Object.entries(MODULE_FEATURES)) {
    const moduleLabels = labels.filter((row) => row.module === module);
    const columns = [...featureNames, 'label', 'source', 'decided_on', 'ref'];
    const lines = [columns.join(',')];
    moduleLabels.forEach((row) => {
      const sourceCounts = counts[module][row.source];
      if (sourceCounts) {
        if (row.label === 1) sourceCounts.fraud += 1;
        else sourceCounts.genuine += 1;
        sourceCounts.total += 1;
      }
      const values = featureNames.map((name) => row.features[name]);
      values.push(
        row.label,
        row.source,
        new Date(row.decidedOn).toISOString().slice(0, 10),
        makeReference(row.id),
      );
      lines.push(values.map(csvCell).join(','));
    });
    await fs.writeFile(
      path.join(dataDirectory, `admin_labels_${module}.csv`),
      `${lines.join('\n')}\n`,
      'utf8',
    );
  }
  return counts;
}

module.exports = {
  MODULE_FEATURES,
  getSummary,
  exportCsv,
};
