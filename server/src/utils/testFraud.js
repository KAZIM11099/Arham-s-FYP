require('dotenv').config();
process.env.AI_ENABLED = 'false';

const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const LoginLog = require('../models/LoginLog');
const Review = require('../models/Review');
const Complaint = require('../models/Complaint');
const Notification = require('../models/Notification');
const fraudService = require('../services/fraudService');
const aiClient = require('../services/aiClient');
const featureService = require('../services/featureService');
const ruleEngine = require('../services/ruleEngine');
const transactionService = require('../services/transactionService');
const fraudConfig = require('../config/fraudConfig');

const dayMs = 24 * 60 * 60 * 1000;
let userIndex = 0;
const scenarioRows = [];

function decisionForRisk(risk) {
  if (risk < fraudConfig.thresholds.otp) return 'approve';
  if (risk < fraudConfig.thresholds.hold) return 'otp';
  if (risk < fraudConfig.thresholds.block) return 'hold';
  return 'block';
}

function testRiskCombinationPolicy() {
  assert.equal(featureService.calculateAmountZ(3000, Array(6).fill(500)), 10);
  assert.equal(featureService.calculateAmountZ(-3000, Array(6).fill(500)), -10);
  assert.equal(featureService.calculateAmountZ(6000, []), 3);
  assert.equal(
    fraudService.sanitizeAiReason('AI model (ATO): z-score 10.0 raises the risk.'),
    'AI model (ATO): an unusually high payment amount for this Sender.',
  );
  const noHistoryReasons = ruleEngine.scoreRules({
    ato: { device_changed: 1, failed_logins_24h: 0, amount_z: 5, is_new_receiver: 0 },
    scam_receiver: {
      receiver_complaints: 0,
      receiver_trust: 65,
      receiver_age_days: 365,
      amount_z: 0,
    },
    collusion: {
      pair_txn_count: 0,
      both_accounts_new: 0,
      reciprocal_5star_count: 0,
      receiver_other_senders_count: 4,
    },
  }).reasons;
  assert.ok(noHistoryReasons.some((reason) => (
    reason.text === 'This Sender has little payment history, so a high amount is treated carefully.'
  )));

  const cases = [
    { rules: 0, ai: 0.95, expected: 0.84, decision: 'hold', capped: true },
    { rules: 0.65, ai: 0.95, expected: 0.95, decision: 'block', capped: false },
    { rules: 0.55, ai: 0.85, expected: 0.84, decision: 'hold', capped: true },
    { rules: 0.9, ai: 0.1, expected: 0.9, decision: 'block', capped: false },
    { rules: 0.2, ai: null, expected: 0.2, decision: 'approve', capped: false },
    { rules: 0, ai: 0.2, expected: 0.2, decision: 'approve', capped: false },
    { rules: 0.2, ai: 0.5, expected: 0.5, decision: 'otp', capped: false },
  ];

  cases.forEach(({ rules, ai, expected, decision, capped }) => {
    const result = fraudService.combineRisks(
      { ato: rules, scam_receiver: 0, collusion: 0 },
      { ato: ai, scam_receiver: null, collusion: null },
      fraudConfig,
    );
    assert.equal(result.final.ato, expected);
    assert.equal(decisionForRisk(result.final.ato), decision);
    assert.equal(result.capped.includes('ato'), capped);
  });
}

function createTemporaryDatabaseUri(uri) {
  const databaseUrl = new URL(uri);
  const baseName = databaseUrl.pathname.replace(/^\/+/, '').split('/')[0] || 'fyp_trust_platform';
  databaseUrl.pathname = `/${baseName}_fraud_${Date.now()}`;
  return databaseUrl.toString();
}

async function createUser(label, { ageDays = 60, trustScore = 50, walletBalance = 5000 } = {}) {
  userIndex += 1;
  const user = await User.create({
    name: label,
    email: `${label.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${process.pid}-${userIndex}@fraud.test`,
    passwordHash: 'test-password-hash',
    trustScore,
    walletBalance,
  });
  if (ageDays !== 0) {
    const createdAt = new Date(Date.now() - ageDays * dayMs);
    await User.collection.updateOne(
      { _id: user._id },
      { $set: { createdAt } },
    );
    user.createdAt = createdAt;
  }
  return User.findById(user._id);
}

async function createTransactions(sender, receiver, count, { status = 'completed' } = {}) {
  return Transaction.insertMany(Array.from({ length: count }, () => ({
    senderId: sender._id,
    receiverId: receiver._id,
    amount: 1000,
    description: 'Fraud test history',
    status,
    decision: status === 'completed' ? 'approve' : undefined,
  })));
}

async function createAmountHistory(sender, partner) {
  return createTransactions(sender, partner, 5);
}

async function checkScenario(name, input, expectation) {
  const result = await fraudService.check(input);
  assert.equal(result.features.featureVersion, 2);
  assert.ok(
    expectation(result),
    `${name} produced unexpected result: ${JSON.stringify(result)}`,
  );
  scenarioRows.push({
    scenario: name,
    risk: result.riskScore.toFixed(3),
    decision: result.decision,
    reasons: result.reasons.join('; ') || 'None',
  });
  return result;
}

async function runRuleScenarios() {
  testRiskCombinationPolicy();

  const sanitizerFeatures = {
    ato: {
      device_changed: 0,
      failed_logins_24h: 0,
      amount_z: 60,
      is_new_receiver: 0,
    },
  };
  const aiSanitization = aiClient.sanitizeForAi(sanitizerFeatures);
  assert.equal(aiSanitization.payload.ato.amount_z, 10);
  assert.deepEqual(aiSanitization.clippedFeatures, ['ato.amount_z']);
  assert.equal(sanitizerFeatures.ato.amount_z, 60);

  const [normalSender, normalPartner, normalReceiver] = await Promise.all([
    createUser('Normal Sender'),
    createUser('Normal History Receiver'),
    createUser('Normal Receiver'),
  ]);
  await createAmountHistory(normalSender, normalPartner);
  await checkScenario('Normal payment with history', {
    sender: normalSender,
    receiver: normalReceiver,
    amount: 1000,
  }, (result) => result.decision === 'approve');

  const [newReceiverSender, newReceiver] = await Promise.all([
    createUser('New Receiver Sender', { ageDays: 0 }),
    createUser('New Receiver', { ageDays: 0 }),
  ]);
  await checkScenario('New Receiver alone', {
    sender: newReceiverSender,
    receiver: newReceiver,
    amount: 250,
  }, (result) => result.decision === 'approve');

  const [deviceSender, deviceReceiver, deviceHistory] = await Promise.all([
    createUser('Device Sender'),
    createUser('Device Receiver'),
    createUser('Device History Receiver'),
  ]);
  await createAmountHistory(deviceSender, deviceHistory);
  await createTransactions(deviceSender, deviceReceiver, 1);
  await checkScenario('New device alone', {
    sender: deviceSender,
    receiver: deviceReceiver,
    amount: 1000,
    auth: { isNewDevice: true, iat: Math.floor(Date.now() / 1000) },
  }, (result) => result.decision === 'approve');

  const [largeSender, largeReceiver, largeHistory] = await Promise.all([
    createUser('Large Payment Sender'),
    createUser('Large Payment Receiver'),
    createUser('Large Payment History Receiver'),
  ]);
  await createAmountHistory(largeSender, largeHistory);
  const largeResult = await checkScenario('Large amount z-score 4 alone', {
    sender: largeSender,
    receiver: largeReceiver,
    amount: 3000,
  }, (result) => result.decision === 'approve');
  assert.equal(largeResult.features.common.amount_z, 4);
  assert.deepEqual(largeResult.features.context, {
    avgAmount: 1000,
    amountRatio: 3,
    historyCount: 5,
  });
  console.log('Amount adjustment: testFraud S4 old PKR 1,400; new PKR 3,000; amount_z 4.0.');

  const [takeoverSender, takeoverReceiver, takeoverHistory] = await Promise.all([
    createUser('Takeover Sender'),
    createUser('Takeover Receiver'),
    createUser('Takeover History Receiver'),
  ]);
  await createAmountHistory(takeoverSender, takeoverHistory);
  await LoginLog.insertMany(Array.from({ length: 5 }, (_, index) => ({
    userId: takeoverSender._id,
    email: takeoverSender.email,
    success: false,
    deviceId: `failed-device-${index}`,
  })));
  const takeoverResult = await checkScenario('New device, failed logins, high amount and new Receiver', {
    sender: takeoverSender,
    receiver: takeoverReceiver,
    amount: 4000,
    auth: { isNewDevice: true, iat: Math.floor(Date.now() / 1000) },
  }, (result) => result.decision === 'block');
  assert.equal(takeoverResult.features.common.amount_z, 6);
  assert.ok(takeoverResult.reasons.some((reason) => (
    reason.includes('The payment amount (PKR 4,000) is about 4.0 times')
  )));
  console.log('Amount adjustment: testFraud S5 old PKR 1,600; new PKR 4,000; amount_z 6.0.');

  const [partialAtoSender, partialAtoReceiver, partialAtoHistory] = await Promise.all([
    createUser('Partial ATO Sender'),
    createUser('Partial ATO Receiver'),
    createUser('Partial ATO History Receiver'),
  ]);
  await createAmountHistory(partialAtoSender, partialAtoHistory);
  const partialAtoResult = await checkScenario('New device and high amount', {
    sender: partialAtoSender,
    receiver: partialAtoReceiver,
    amount: 4000,
    auth: { isNewDevice: true, iat: Math.floor(Date.now() / 1000) },
  }, (result) => result.decision === 'hold' || result.decision === 'otp');
  assert.equal(partialAtoResult.features.common.amount_z, 6);
  console.log('Amount adjustment: testFraud S6 old PKR 1,600; new PKR 4,000; amount_z 6.0.');

  const [scamSender, scamReceiver, scamComplainant] = await Promise.all([
    createUser('Scam Check Sender'),
    createUser('Scam Check Receiver', { ageDays: 3, trustScore: 22 }),
    createUser('Scam Complainant'),
  ]);
  const complaintTransactions = await createTransactions(scamComplainant, scamReceiver, 3);
  await Complaint.insertMany(complaintTransactions.map((transaction) => ({
    complainantId: scamComplainant._id,
    againstUserId: scamReceiver._id,
    transactionId: transaction._id,
    reason: 'fraud_scam',
    description: 'Complaint used for fraud scoring tests',
    status: 'resolved',
  })));
  await checkScenario('Receiver complaints, low trust and new account', {
    sender: scamSender,
    receiver: scamReceiver,
    amount: 250,
  }, (result) => result.decision === 'hold' || result.decision === 'block');

  const [cleanSender, cleanReceiver] = await Promise.all([
    createUser('Clean Sender', { ageDays: 0 }),
    createUser('Clean New Receiver', { ageDays: 0, trustScore: 50 }),
  ]);
  await checkScenario('New Receiver with no complaints', {
    sender: cleanSender,
    receiver: cleanReceiver,
    amount: 250,
  }, (result) => result.decision === 'approve');

  const [collusionSender, collusionReceiver] = await Promise.all([
    createUser('Collusion Sender', { ageDays: 5 }),
    createUser('Collusion Receiver', { ageDays: 10 }),
  ]);
  const pairTransactions = await createTransactions(collusionSender, collusionReceiver, 9);
  await Review.insertMany([
    {
      transactionId: pairTransactions[0]._id,
      reviewerId: collusionSender._id,
      revieweeId: collusionReceiver._id,
      rating: 5,
    },
    {
      transactionId: pairTransactions[1]._id,
      reviewerId: collusionSender._id,
      revieweeId: collusionReceiver._id,
      rating: 5,
    },
    {
      transactionId: pairTransactions[0]._id,
      reviewerId: collusionReceiver._id,
      revieweeId: collusionSender._id,
      rating: 5,
    },
    {
      transactionId: pairTransactions[1]._id,
      reviewerId: collusionReceiver._id,
      revieweeId: collusionSender._id,
      rating: 5,
    },
  ]);
  const newAccountsResult = await checkScenario('Nine payments and reciprocal five-star reviews', {
    sender: collusionSender,
    receiver: collusionReceiver,
    amount: 250,
  }, (result) => result.decision === 'hold' || result.decision === 'block');
  assert.ok(
    ['hold', 'block'].includes(newAccountsResult.decision),
    'Two new accounts with nine payments and reciprocal reviews should reach review or block.',
  );

  const [oldFriendSender, oldFriendReceiver, otherSenderA, otherSenderB] = await Promise.all([
    createUser('Old Friend Sender', { ageDays: 90 }),
    createUser('Old Friend Receiver', { ageDays: 90 }),
    createUser('Other Sender A'),
    createUser('Other Sender B'),
  ]);
  await createTransactions(oldFriendSender, oldFriendReceiver, 8);
  await createTransactions(otherSenderA, oldFriendReceiver, 1);
  await createTransactions(otherSenderB, oldFriendReceiver, 1);
  const oldFriendsResult = await checkScenario('Old friends with eight payments and no reciprocal reviews', {
    sender: oldFriendSender,
    receiver: oldFriendReceiver,
    amount: 1000,
  }, (result) => result.decision === 'approve'
    && result.moduleRisks.collusion < fraudConfig.thresholds.otp);
  assert.ok(oldFriendsResult.moduleRisks.collusion < 0.30);

  const originalScoreRules = ruleEngine.scoreRules;
  ruleEngine.scoreRules = () => {
    throw new Error('Injected fraud rule failure');
  };
  try {
    await checkScenario('Unexpected rule error fails safe', {
      sender: normalSender,
      receiver: normalReceiver,
      amount: 1000,
    }, (result) => result.decision === 'hold'
      && result.reasons.includes('Safety check could not be completed'));
  } finally {
    ruleEngine.scoreRules = originalScoreRules;
  }
}

async function createOtpPayment(sender, receiver) {
  return transactionService.createTransaction(sender, {
    receiverId: receiver._id,
    amount: 50,
    description: 'OTP test payment',
  });
}

async function runOtpScenarios() {
  const originalFraudCheck = fraudService.check;
  fraudService.check = async () => ({
    riskScore: 0.3,
    decision: 'otp',
    reasons: ['OTP test decision'],
    features: {
      common: { amount_z: 0 },
      ato: {},
      scam_receiver: {},
      collusion: {},
      moduleRisks: { ato: 0.3, scam_receiver: 0, collusion: 0 },
      source: 'rules',
    },
    moduleRisks: { ato: 0.3, scam_receiver: 0, collusion: 0 },
    source: 'rules',
  });

  try {
    const [correctSender, correctReceiver] = await Promise.all([
      createUser('OTP Correct Sender'),
      createUser('OTP Correct Receiver'),
    ]);
    const correctStart = await createOtpPayment(correctSender, correctReceiver);
    assert.equal(correctStart.transaction.status, 'awaiting_verification');
    assert.equal(Object.hasOwn(correctStart.transaction.toJSON(), 'otpCode'), false);
    const correctRecord = await Transaction.findById(correctStart.transaction._id)
      .select('+otpCode');
    const serializedStart = JSON.parse(JSON.stringify(correctStart));
    assert.equal(Object.hasOwn(serializedStart.transaction, 'otpCode'), false);
    assert.equal(
      'demoOtp' in serializedStart,
      fraudConfig.otp.demoMode,
      'The OTP is exposed only as demoOtp when demo mode is enabled',
    );
    if (fraudConfig.otp.demoMode) {
      assert.equal(serializedStart.demoOtp, correctRecord.otpCode);
    }
    const completed = await transactionService.verifyOtp(
      correctRecord._id,
      correctSender._id,
      correctRecord.otpCode,
    );
    assert.equal(completed.transaction.status, 'completed');
    assert.equal((await User.findById(correctSender._id)).walletBalance, 4950);
    assert.equal((await User.findById(correctReceiver._id)).walletBalance, 5050);

    const [concurrentSender, concurrentReceiver] = await Promise.all([
      createUser('OTP Concurrent Sender'),
      createUser('OTP Concurrent Receiver'),
    ]);
    const concurrentStart = await createOtpPayment(concurrentSender, concurrentReceiver);
    const concurrentRecord = await Transaction.findById(concurrentStart.transaction._id)
      .select('+otpCode');
    const concurrentResults = await Promise.allSettled(
      Array.from({ length: 3 }, () => transactionService.verifyOtp(
        concurrentRecord._id,
        concurrentSender._id,
        concurrentRecord.otpCode,
      )),
    );
    assert.equal(
      concurrentResults.filter((result) => result.status === 'fulfilled').length,
      1,
    );
    assert.equal(
      concurrentResults.filter((result) => result.status === 'rejected').length,
      2,
    );
    assert.equal(
      (await Transaction.findById(concurrentRecord._id)).status,
      'completed',
    );
    assert.equal((await User.findById(concurrentSender._id)).walletBalance, 4950);
    assert.equal((await User.findById(concurrentReceiver._id)).walletBalance, 5050);

    const [attemptSender, attemptReceiver] = await Promise.all([
      createUser('OTP Concurrent Attempts Sender'),
      createUser('OTP Concurrent Attempts Receiver'),
    ]);
    const attemptStart = await createOtpPayment(attemptSender, attemptReceiver);
    const attemptRecord = await Transaction.findById(attemptStart.transaction._id)
      .select('+otpCode');
    await Promise.allSettled(
      Array.from({ length: fraudConfig.otp.maxAttempts + 2 }, () => (
        transactionService.verifyOtp(
          attemptRecord._id,
          attemptSender._id,
          '000000',
        )
      )),
    );
    const blockedAttempts = await Transaction.findById(attemptRecord._id);
    assert.equal(blockedAttempts.status, 'blocked');
    assert.equal(blockedAttempts.otpAttempts, fraudConfig.otp.maxAttempts);

    const [raceSender, raceReceiver] = await Promise.all([
      createUser('OTP Cancel Race Sender'),
      createUser('OTP Cancel Race Receiver'),
    ]);
    const raceStart = await createOtpPayment(raceSender, raceReceiver);
    const raceRecord = await Transaction.findById(raceStart.transaction._id)
      .select('+otpCode');
    const raceResults = await Promise.allSettled([
      transactionService.verifyOtp(raceRecord._id, raceSender._id, raceRecord.otpCode),
      transactionService.cancelTransaction(raceRecord._id, raceSender._id),
    ]);
    assert.equal(
      raceResults.filter((result) => result.status === 'fulfilled').length,
      1,
    );
    const raceTransaction = await Transaction.findById(raceRecord._id);
    if (raceTransaction.status === 'completed') {
      assert.equal((await User.findById(raceSender._id)).walletBalance, 4950);
      assert.equal((await User.findById(raceReceiver._id)).walletBalance, 5050);
    } else {
      assert.equal(raceTransaction.status, 'rejected');
      assert.equal((await User.findById(raceSender._id)).walletBalance, 5000);
      assert.equal((await User.findById(raceReceiver._id)).walletBalance, 5000);
    }

    const [wrongSender, wrongReceiver] = await Promise.all([
      createUser('OTP Wrong Sender'),
      createUser('OTP Wrong Receiver'),
    ]);
    const wrongStart = await createOtpPayment(wrongSender, wrongReceiver);
    for (const attemptsLeft of [2, 1]) {
      await assert.rejects(
        transactionService.verifyOtp(wrongStart.transaction._id, wrongSender._id, '000000'),
        (error) => error.statusCode === 400 && error.data?.attemptsLeft === attemptsLeft,
      );
    }
    const blockedWrongCode = await transactionService.verifyOtp(
      wrongStart.transaction._id,
      wrongSender._id,
      '000000',
    );
    assert.equal(blockedWrongCode.transaction.status, 'blocked');
    assert.equal(blockedWrongCode.transaction.otpAttempts, fraudConfig.otp.maxAttempts);
    assert.ok(blockedWrongCode.transaction.reasons.includes('Too many incorrect verification attempts'));
    assert.equal(
      await Notification.countDocuments({
        transactionId: wrongStart.transaction._id,
        type: 'fraud_block',
      }),
      1,
    );

    const [expiredSender, expiredReceiver] = await Promise.all([
      createUser('OTP Expired Sender'),
      createUser('OTP Expired Receiver'),
    ]);
    const expiredStart = await createOtpPayment(expiredSender, expiredReceiver);
    await Transaction.updateOne(
      { _id: expiredStart.transaction._id },
      { $set: { otpExpiresAt: new Date(Date.now() - 1000) } },
    );
    const expiredResult = await transactionService.verifyOtp(
      expiredStart.transaction._id,
      expiredSender._id,
      '000000',
    );
    assert.equal(expiredResult.transaction.status, 'blocked');
    assert.ok(expiredResult.transaction.reasons.includes('Verification code expired'));

    const [balanceSender, balanceReceiver] = await Promise.all([
      createUser('OTP Balance Sender'),
      createUser('OTP Balance Receiver'),
    ]);
    const balanceStart = await createOtpPayment(balanceSender, balanceReceiver);
    const balanceRecord = await Transaction.findById(balanceStart.transaction._id)
      .select('+otpCode');
    await User.updateOne({ _id: balanceSender._id }, { $set: { walletBalance: 0 } });
    await assert.rejects(
      transactionService.verifyOtp(
        balanceStart.transaction._id,
        balanceSender._id,
        balanceRecord.otpCode,
      ),
      (error) => error.statusCode === 400
        && error.data?.transaction?.status === 'rejected',
    );
    assert.equal((await User.findById(balanceReceiver._id)).walletBalance, 5000);

    const [cancelSender, cancelReceiver] = await Promise.all([
      createUser('OTP Cancel Sender'),
      createUser('OTP Cancel Receiver'),
    ]);
    const cancelStart = await createOtpPayment(cancelSender, cancelReceiver);
    const cancelled = await transactionService.cancelTransaction(
      cancelStart.transaction._id,
      cancelSender._id,
    );
    assert.equal(cancelled.transaction.status, 'rejected');
    assert.equal((await User.findById(cancelSender._id)).walletBalance, 5000);
  } finally {
    fraudService.check = originalFraudCheck;
  }
}

async function main() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is not set');
  }

  try {
    await mongoose.connect(createTemporaryDatabaseUri(process.env.MONGO_URI));
    await Promise.all([
      Transaction.init(),
      LoginLog.init(),
      Review.init(),
      Complaint.init(),
      Notification.init(),
    ]);
    await runRuleScenarios();
    await runOtpScenarios();
    console.table(scenarioRows);
    console.log('Fraud pipeline and OTP checks passed.');
  } finally {
    if (mongoose.connection.readyState === 1) {
      try {
        await mongoose.connection.dropDatabase();
      } finally {
        await mongoose.disconnect();
      }
    }
  }
}

main().catch((error) => {
  console.error('Fraud pipeline test failed:', error);
  process.exitCode = 1;
});
