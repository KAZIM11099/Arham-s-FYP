require('dotenv').config();
process.env.AI_ENABLED = 'false';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const mongoose = require('mongoose');
const TrainingLabel = require('../models/TrainingLabel');
const Transaction = require('../models/Transaction');
const labelService = require('../services/labelService');

const MODULES = ['ato', 'scam_receiver', 'collusion'];

function temporaryDatabaseUri(uri) {
  const parsed = new URL(uri);
  const name = parsed.pathname.replace(/^\/+/, '').split('/')[0] || 'fyp_trust_platform';
  parsed.pathname = `/${name}_labels_${Date.now()}`;
  return parsed.toString();
}

function makeFeatures(amountZ = 1) {
  return {
    ato: {
      device_changed: 0,
      failed_logins_24h: 0,
      amount_z: amountZ,
      is_new_receiver: 0,
    },
    scam_receiver: {
      receiver_complaints: 0,
      receiver_trust: 65,
      receiver_age_days: 365,
      amount_z: amountZ,
    },
    collusion: {
      pair_txn_count: 2,
      both_accounts_new: 0,
      reciprocal_5star_count: 0,
      receiver_other_senders_count: 4,
    },
  };
}

async function addTransaction({
  action,
  fraudType,
  risks = { ato: 0.2, scam_receiver: 0.3, collusion: 0.7 },
  featureVersion = 2,
  amountZ = 1,
  omitFeature,
}) {
  const features = {
    ...makeFeatures(amountZ),
    featureVersion,
    moduleRisks: risks,
  };
  if (omitFeature) delete features[omitFeature];
  return Transaction.create({
    senderId: new mongoose.Types.ObjectId(),
    receiverId: new mongoose.Types.ObjectId(),
    amount: 100,
    status: action === 'approve' ? 'completed' : 'rejected',
    decision: action === 'approve' ? 'hold' : 'block',
    features,
    adminDecision: {
      action,
      ...(fraudType ? { fraudType } : {}),
      decidedAt: new Date('2026-12-01T10:00:00.000Z'),
    },
  });
}

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set');
  const originalDataDirectory = process.env.AI_SERVICE_DATA_DIR;
  const originalSalt = process.env.LABEL_SALT;
  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'trust-labels-'));
  process.env.AI_SERVICE_DATA_DIR = tempDirectory;
  process.env.LABEL_SALT = 'label-test-salt';

  await mongoose.connect(temporaryDatabaseUri(process.env.MONGO_URI));
  try {
    await addTransaction({ action: 'approve', amountZ: 60 });
    await addTransaction({ action: 'reject', fraudType: 'ato' });
    await addTransaction({ action: 'reject' });
    await addTransaction({
      action: 'reject',
      risks: { ato: 0.2, scam_receiver: 0.4, collusion: 0.3 },
    });
    await addTransaction({ action: 'reject', fraudType: 'scam_receiver', featureVersion: 1 });
    await addTransaction({ action: 'reject', fraudType: 'collusion', omitFeature: 'collusion' });

    await TrainingLabel.create({
      module: 'ato',
      features: makeFeatures().ato,
      label: 1,
      source: 'simulated_demo',
    });

    const summary = await labelService.getSummary();
    assert.deepEqual(summary.ato.admin, { fraud: 1, genuine: 1, total: 2 });
    assert.deepEqual(summary.scam_receiver.admin, { fraud: 0, genuine: 1, total: 1 });
    assert.deepEqual(summary.collusion.admin, { fraud: 1, genuine: 1, total: 2 });
    assert.deepEqual(summary.ato.simulated_demo, { fraud: 1, genuine: 0, total: 1 });

    const withoutDemo = await labelService.exportCsv({ includeSimulated: false });
    assert.equal(withoutDemo.ato.admin.total, 2);
    const atoPath = path.join(tempDirectory, 'admin_labels_ato.csv');
    const firstExport = await fs.readFile(atoPath, 'utf8');
    const atoLines = firstExport.trim().split(/\r?\n/);
    assert.equal(atoLines.length, 3, 'Simulated labels are excluded by default');
    assert.deepEqual(
      atoLines[0].split(','),
      [...labelService.MODULE_FEATURES.ato, 'label', 'source', 'decided_on', 'ref'],
    );
    const privateColumnNames = ['id', 'email', 'name', 'device_id', 'deviceid', 'ip'];
    atoLines[0].split(',').forEach((column) => {
      assert.equal(privateColumnNames.includes(column.toLowerCase()), false);
    });
    const clippedLine = atoLines.slice(1).find((line) => (
      Number(line.split(',')[2]) === 10 && line.includes(',admin,')
    ));
    assert.ok(clippedLine, 'amount_z is clipped before export');
    const reference = clippedLine.split(',').at(-1);
    assert.equal(reference.length, 8);

    await labelService.exportCsv({ includeSimulated: false });
    const secondExport = await fs.readFile(atoPath, 'utf8');
    const secondClippedLine = secondExport.trim().split(/\r?\n/).slice(1).find((line) => (
      Number(line.split(',')[2]) === 10 && line.includes(',admin,')
    ));
    assert.equal(secondClippedLine.split(',').at(-1), reference);

    const withDemo = await labelService.exportCsv({ includeSimulated: true });
    const withDemoRows = (await fs.readFile(atoPath, 'utf8')).trim().split(/\r?\n/);
    assert.equal(withDemo.ato.simulated_demo.total, 1);
    assert.equal(withDemoRows.length, 4, 'Simulated labels are included only on request');
    for (const module of MODULES) {
      const csv = await fs.readFile(
        path.join(tempDirectory, `admin_labels_${module}.csv`),
        'utf8',
      );
      assert.ok(csv.startsWith([...labelService.MODULE_FEATURES[module], 'label', 'source', 'decided_on', 'ref'].join(',')));
    }

    console.log('Training label checks passed:');
    console.log('- Approvals create genuine labels for all three modules');
    console.log('- Typed and risk-inferred rejections label only the relevant fraud module');
    console.log('- Low-risk, old-version, and incomplete rows are excluded');
    console.log('- CSV feature order, amount clipping, source filtering, privacy, and stable refs verified');
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    await fs.rm(tempDirectory, { recursive: true, force: true });
    if (originalDataDirectory === undefined) delete process.env.AI_SERVICE_DATA_DIR;
    else process.env.AI_SERVICE_DATA_DIR = originalDataDirectory;
    if (originalSalt === undefined) delete process.env.LABEL_SALT;
    else process.env.LABEL_SALT = originalSalt;
  }
}

main().catch((error) => {
  console.error('Training label checks failed:', error);
  process.exitCode = 1;
});
