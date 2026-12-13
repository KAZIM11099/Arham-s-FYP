require('dotenv').config();
process.env.AI_ENABLED = 'false';

const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const app = require('../app');
const Complaint = require('../models/Complaint');
const Review = require('../models/Review');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const aiAdminClient = require('../services/aiAdminClient');
const ApiError = require('../utils/ApiError');

function temporaryDatabaseUri(uri) {
  const parsed = new URL(uri);
  const name = parsed.pathname.replace(/^\/+/, '').split('/')[0] || 'fyp_trust_platform';
  parsed.pathname = `/${name}_admin_${Date.now()}`;
  return parsed.toString();
}

async function createUser(name, tag, role = 'user') {
  return User.create({
    name,
    email: `${tag}-${process.pid}@admin.test`,
    passwordHash: await bcrypt.hash('AdminTest123', 4),
    role,
    walletBalance: 1000,
  });
}

function createTransaction(sender, receiver, amount, decision, risks = {}) {
  return Transaction.create({
    senderId: sender._id,
    receiverId: receiver._id,
    amount,
    status: 'on_hold',
    decision,
    riskScore: Math.max(...Object.values(risks), 0.6),
    reasons: ['Admin test held transaction'],
    features: { moduleRisks: risks, source: 'rules' },
  });
}

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set');
  if (!process.env.JWT_SECRET) process.env.JWT_SECRET = 'admin-test-secret';
  await mongoose.connect(temporaryDatabaseUri(process.env.MONGO_URI));
  const server = app.listen(0);

  try {
    const [admin, secondAdmin, sender, receiver, suspendUser] = await Promise.all([
      createUser('Test Admin', 'admin', 'admin'),
      createUser('Second Admin', 'admin-two', 'admin'),
      createUser('Test Sender', 'sender'),
      createUser('Test Receiver', 'receiver'),
      createUser('Suspension Target', 'suspend'),
    ]);
    const adminToken = jwt.sign({ id: admin.id, role: 'admin' }, process.env.JWT_SECRET);
    const userToken = jwt.sign({ id: sender.id, role: 'user' }, process.env.JWT_SECRET);
    const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

    async function request(path, { method = 'GET', token = adminToken, body } = {}) {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: response.status, body: await response.json() };
    }

    const id = '000000000000000000000001';
    const forbiddenPaths = [
      '/admin/ping',
      '/admin/stats',
      '/admin/stats/charts',
      '/admin/transactions',
      `/admin/transactions/${id}`,
      '/admin/users',
      `/admin/users/${id}`,
      '/admin/fraud-config',
      '/admin/badges',
      '/admin/ai/labels',
      '/admin/ai/retrain/status',
      '/admin/ai/models',
      '/admin/ai/events',
      '/admin/complaints',
      '/admin/reviews',
    ];
    for (const path of forbiddenPaths) {
      const response = await request(path, { token: userToken });
      assert.equal(response.status, 403, `${path} must be admin-only`);
    }
    const forbiddenActions = [
      { path: `/admin/transactions/${id}`, method: 'PATCH', body: { action: 'approve' } },
      { path: `/admin/users/${id}/status`, method: 'PATCH', body: { status: 'suspended', reason: 'No permission' } },
      { path: `/admin/complaints/${id}`, method: 'PATCH', body: { status: 'resolved' } },
      { path: `/admin/reviews/${id}/hide`, method: 'PATCH' },
      { path: '/admin/ai/retrain', method: 'POST', body: { includeSimulated: true } },
      { path: '/admin/ai/promote', method: 'POST', body: { version: '9.9.9' } },
      { path: '/admin/ai/rollback', method: 'POST', body: {} },
      { path: '/admin/trust/recalculate-all', method: 'POST', body: {} },
      { path: `/admin/trust/recalculate/${id}`, method: 'POST', body: {} },
    ];
    for (const action of forbiddenActions) {
      const response = await request(action.path, {
        method: action.method,
        token: userToken,
        body: action.body,
      });
      assert.equal(response.status, 403, `${action.method} ${action.path} must be admin-only`);
    }

    const first = await createTransaction(sender, receiver, 100, 'hold', {
      ato: 0.2,
      scam_receiver: 0.8,
      collusion: 0.1,
    });
    const firstApproval = await request(`/admin/transactions/${first.id}`, {
      method: 'PATCH',
      body: { action: 'approve', note: 'Reviewed and approved', fraudType: 'ato' },
    });
    assert.equal(firstApproval.status, 200);
    assert.equal(firstApproval.body.data.transaction.status, 'completed');
    assert.equal(firstApproval.body.data.transaction.adminDecision.action, 'approve');
    assert.equal(firstApproval.body.data.transaction.adminDecision.adminId, admin.id);
    assert.equal(firstApproval.body.data.transaction.adminDecision.fraudType, undefined);
    assert.equal((await User.findById(sender.id)).walletBalance, 900);
    assert.equal((await User.findById(receiver.id)).walletBalance, 1100);

    const duplicateApproval = await request(`/admin/transactions/${first.id}`, {
      method: 'PATCH',
      body: { action: 'approve' },
    });
    assert.equal(duplicateApproval.status, 409);

    const concurrent = await createTransaction(sender, receiver, 50, 'hold', {
      ato: 0.9,
      scam_receiver: 0.3,
      collusion: 0.1,
    });
    const simultaneous = await Promise.all([
      request(`/admin/transactions/${concurrent.id}`, {
        method: 'PATCH',
        body: { action: 'approve' },
      }),
      request(`/admin/transactions/${concurrent.id}`, {
        method: 'PATCH',
        body: { action: 'approve' },
      }),
    ]);
    assert.deepEqual(simultaneous.map((result) => result.status).sort(), [200, 409]);
    assert.equal((await User.findById(sender.id)).walletBalance, 850);
    assert.equal((await User.findById(receiver.id)).walletBalance, 1150);

    const reject = await createTransaction(sender, receiver, 75, 'hold', {
      ato: 0.1,
      scam_receiver: 0.2,
      collusion: 0.9,
    });
    const beforeReject = await User.findById(sender.id).select('walletBalance');
    const rejection = await request(`/admin/transactions/${reject.id}`, {
      method: 'PATCH',
      body: { action: 'reject', fraudType: 'collusion' },
    });
    assert.equal(rejection.status, 200);
    assert.equal(rejection.body.data.transaction.status, 'rejected');
    assert.equal(rejection.body.data.transaction.adminDecision.fraudType, 'collusion');
    assert.equal((await User.findById(sender.id)).walletBalance, beforeReject.walletBalance);

    const insufficient = await createTransaction(sender, receiver, 500, 'hold', {
      ato: 0.5,
      scam_receiver: 0.4,
      collusion: 0.2,
    });
    await User.updateOne({ _id: sender.id }, { $set: { walletBalance: 100 } });
    const receiverBalanceBeforeFailedApproval = (await User.findById(receiver.id)).walletBalance;
    const failedApproval = await request(`/admin/transactions/${insufficient.id}`, {
      method: 'PATCH',
      body: { action: 'approve' },
    });
    assert.equal(failedApproval.status, 400);
    const failedRecord = await Transaction.findById(insufficient.id);
    assert.equal(failedRecord.status, 'rejected');
    assert.ok(failedRecord.reasons.includes('Insufficient balance at approval time'));
    assert.equal((await User.findById(sender.id)).walletBalance, 100);
    assert.equal((await User.findById(receiver.id)).walletBalance, receiverBalanceBeforeFailedApproval);

    await User.updateOne({ _id: sender.id }, { $set: { walletBalance: 1000 } });
    await Transaction.create({
      senderId: sender.id,
      receiverId: receiver.id,
      amount: 25,
      status: 'blocked',
      decision: 'block',
      riskScore: 0.9,
      features: { source: 'rules' },
    });
    await Transaction.create({
      senderId: sender.id,
      receiverId: receiver.id,
      amount: 20,
      status: 'awaiting_verification',
      decision: 'otp',
      riskScore: 0.4,
    });
    await Complaint.create({
      transactionId: first.id,
      complainantId: sender.id,
      againstUserId: receiver.id,
      reason: 'other',
      description: 'This complaint is pending for the admin panel statistics test.',
    });
    await Review.create({
      transactionId: first.id,
      reviewerId: sender.id,
      revieweeId: receiver.id,
      rating: 1,
      comment: 'Flagged test review',
      isFlagged: true,
      weight: 0,
      flagReasons: ['Test flag'],
    });

    const stats = await request('/admin/stats');
    assert.equal(stats.status, 200);
    assert.deepEqual(stats.body.data.users, { total: 5, active: 5, suspended: 0 });
    assert.deepEqual(stats.body.data.transactions, {
      total: 6,
      completed: 2,
      onHold: 0,
      blocked: 1,
      awaitingVerification: 1,
      rejected: 2,
    });
    assert.equal(stats.body.data.fraudRate, 83.3);
    assert.equal(stats.body.data.totalVolume, 150);
    assert.equal(stats.body.data.pendingComplaints, 1);
    assert.equal(stats.body.data.flaggedReviews, 1);
    const charts = await request('/admin/stats/charts?days=14');
    assert.equal(charts.status, 200);
    assert.deepEqual(charts.body.data.flagsByFraudType, {
      ato: 2,
      scam_receiver: 1,
      collusion: 1,
      unknown: 1,
    });
    assert.equal(charts.body.data.perDay.length, 14);
    const complaintList = await request('/admin/complaints?status=pending');
    assert.equal(complaintList.status, 200);
    assert.equal(complaintList.body.data.items[0].reason, 'other');
    assert.ok(complaintList.body.data.items[0].description.includes('statistics test'));
    assert.equal(complaintList.body.data.items[0].complainantId.name, sender.name);
    const reviewList = await request('/admin/reviews?flagged=true');
    assert.equal(reviewList.status, 200);
    assert.equal(reviewList.body.data.items[0].reviewerId.name, sender.name);
    assert.equal(reviewList.body.data.items[0].revieweeId.name, receiver.name);
    const transactionList = await request('/admin/transactions?decision=hold&q=Test%20Sender');
    assert.equal(transactionList.status, 200);
    assert.ok(transactionList.body.data.items.length >= 4);
    assert.equal(transactionList.body.data.items[0].senderId.name, sender.name);
    const userDetails = await request(`/admin/users/${sender.id}`);
    assert.equal(userDetails.status, 200);
    assert.ok(Array.isArray(userDetails.body.data.trust.factors));
    assert.equal(userDetails.body.data.counts.sent, 6);
    const config = await request('/admin/fraud-config');
    assert.equal(config.status, 200);
    assert.equal(config.body.data.ai.enabled, false);
    assert.equal(typeof config.body.data.ai.reachable, 'boolean');
    assert.ok(
      config.body.data.modelMetrics === null
      || typeof config.body.data.modelMetrics === 'object',
    );
    assert.equal(config.body.data.fraudPolicy.aiAloneCap, 0.84);
    assert.equal(config.body.data.fraudPolicy.ruleAgreementRisk, 0.60);
    assert.equal(typeof config.body.data.fraudPolicy.description, 'string');
    assert.equal(config.body.data.thresholds.otp, 0.3);
    const badges = await request('/admin/badges');
    assert.equal(badges.status, 200);
    assert.equal(typeof badges.body.data.onHold, 'number');
    assert.equal(typeof badges.body.data.pendingComplaints, 'number');
    assert.equal(JSON.stringify(config.body.data).includes('JWT_SECRET'), false);

    const suspension = await request(`/admin/users/${suspendUser.id}/status`, {
      method: 'PATCH',
      body: { status: 'suspended', reason: 'Testing account suspension' },
    });
    assert.equal(suspension.status, 200);
    const loginAfterSuspension = await request('/auth/login', {
      method: 'POST',
      token: null,
      body: {
        email: suspendUser.email,
        password: 'AdminTest123',
        deviceId: 'admin-test-device',
      },
    });
    assert.equal(loginAfterSuspension.status, 403);
    for (const target of [admin, secondAdmin]) {
      const forbiddenSuspend = await request(`/admin/users/${target.id}/status`, {
        method: 'PATCH',
        body: { status: 'suspended', reason: 'Must not be allowed' },
      });
      assert.equal(forbiddenSuspend.status, 403);
    }
    const reactivation = await request(`/admin/users/${suspendUser.id}/status`, {
      method: 'PATCH',
      body: { status: 'active' },
    });
    assert.equal(reactivation.status, 200);
    assert.equal(reactivation.body.data.suspendedReason, undefined);
    const loginAfterReactivation = await request('/auth/login', {
      method: 'POST',
      token: null,
      body: {
        email: suspendUser.email,
        password: 'AdminTest123',
        deviceId: 'admin-test-device',
      },
    });
    assert.equal(loginAfterReactivation.status, 200);

    const allUsers = await request('/admin/users?status=active&page=1&limit=2');
    assert.equal(allUsers.status, 200);
    assert.equal(allUsers.body.data.pagination.total, 5);
    const details = await request(`/admin/transactions/${first.id}`);
    assert.equal(details.status, 200);
    assert.equal(Object.hasOwn(details.body.data.transaction, 'otpCode'), false);
    assert.equal(details.body.data.sender._id, sender.id);
    assert.equal(details.body.data.receiver._id, receiver.id);

    await Transaction.create({
      senderId: sender.id,
      receiverId: receiver.id,
      amount: 40,
      status: 'rejected',
      decision: 'hold',
      riskScore: 0.7,
      features: {
        featureVersion: 2,
        moduleRisks: { ato: 0.2, scam_receiver: 0.7, collusion: 0.3 },
        ato: { device_changed: 0, failed_logins_24h: 0, amount_z: 0, is_new_receiver: 0 },
        scam_receiver: {
          receiver_complaints: 1,
          receiver_trust: 45,
          receiver_age_days: 10,
          amount_z: 2,
        },
        collusion: {
          pair_txn_count: 2,
          both_accounts_new: 0,
          reciprocal_5star_count: 0,
          receiver_other_senders_count: 4,
        },
      },
      adminDecision: {
        action: 'reject',
        fraudType: 'scam_receiver',
        adminId: admin.id,
        decidedAt: new Date(),
      },
    });
    const labels = await request('/admin/ai/labels');
    assert.equal(labels.status, 200);
    assert.equal(labels.body.data.modules.scam_receiver.admin.fraud, 1);
    assert.equal(labels.body.data.modules.scam_receiver.admin.total, 1);
    assert.equal(labels.body.data.modules.ato.admin.total, 0);
    assert.equal(labels.body.data.thresholds.minimum, 20);

    const originalPromote = aiAdminClient.promote;
    aiAdminClient.promote = async () => {
      throw new ApiError(409, 'Unknown model version');
    };
    try {
      const unknownPromote = await request('/admin/ai/promote', {
        method: 'POST',
        body: { version: '9.9.9' },
      });
      assert.equal(unknownPromote.status, 409);
      assert.match(unknownPromote.body.message, /Unknown model version/);
    } finally {
      aiAdminClient.promote = originalPromote;
    }

    console.log('Admin API checks passed:');
    console.log('- Normal users receive 403 across all admin AI model routes');
    console.log('- Atomic approval transfers money once; duplicate decisions conflict');
    console.log('- Rejection and insufficient-balance approval move no funds');
    console.log('- Stats, charts, highest module flags, and pagination match test data');
    console.log('- Suspended login is denied; reactivation restores login');
    console.log('- Admin self-suspension and suspending another admin are denied');
    console.log('- Admin label summaries and unknown-version promotion errors are verified');
  } finally {
    await new Promise((resolve, reject) => server.close((error) => (
      error ? reject(error) : resolve()
    )));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error('Admin API checks failed:', error);
  process.exitCode = 1;
});
