require('dotenv').config();
process.env.AI_ENABLED = 'false';

const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const Review = require('../models/Review');
const Complaint = require('../models/Complaint');
const TrustHistory = require('../models/TrustHistory');
const trustService = require('../services/trustService');

function createTemporaryDatabaseUri(uri) {
  const databaseUrl = new URL(uri);
  const baseName = databaseUrl.pathname.replace(/^\/+/, '').split('/')[0] || 'fyp_trust_platform';
  databaseUrl.pathname = `/${baseName}_trust_${Date.now()}`;
  return databaseUrl.toString();
}

async function createTestUser(name, email) {
  return User.create({
    name,
    email,
    passwordHash: 'test-password-hash',
  });
}

function assertValidScore(score) {
  assert.equal(Number.isInteger(score), true, 'Trust score must be an integer');
  assert.ok(score >= 0 && score <= 100, 'Trust score must be between 0 and 100');
}

async function runTrustTests() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is not set');
  }

  await mongoose.connect(createTemporaryDatabaseUri(process.env.MONGO_URI));
  const [newUser, activeUser, otherUser] = await Promise.all([
    createTestUser('New User', `new-${process.pid}@trust.test`),
    createTestUser('Active User', `active-${process.pid}@trust.test`),
    createTestUser('Other User', `other-${process.pid}@trust.test`),
  ]);

  const newUserResult = await trustService.computeTrust(newUser._id);
  assert.equal(newUserResult.finalScore, 50, 'A brand new user should start at 50');
  assertValidScore(newUserResult.finalScore);

  const activeTransactions = await Transaction.insertMany(Array.from({ length: 12 }, () => ({
    senderId: activeUser._id,
    receiverId: otherUser._id,
    amount: 25,
    description: 'Trust score test',
    status: 'completed',
    decision: 'approve',
  })));
  await Review.insertMany([
    {
      transactionId: new mongoose.Types.ObjectId(),
      reviewerId: otherUser._id,
      revieweeId: activeUser._id,
      rating: 5,
      weight: 1,
    },
    {
      transactionId: new mongoose.Types.ObjectId(),
      reviewerId: otherUser._id,
      revieweeId: activeUser._id,
      rating: 5,
      weight: 1,
    },
  ]);

  const beforeComplaints = await trustService.computeTrust(activeUser._id);
  assert.ok(
    beforeComplaints.finalScore > 50,
    'A user with 12 completed Transactions and no complaints should score above 50',
  );
  assertValidScore(beforeComplaints.finalScore);

  await Complaint.insertMany(Array.from({ length: 3 }, (_, index) => ({
    complainantId: otherUser._id,
    againstUserId: activeUser._id,
    transactionId: activeTransactions[index]._id,
    reason: 'fraud_scam',
    description: 'Upheld complaint for trust test',
    status: 'resolved',
  })));
  const afterComplaints = await trustService.computeTrust(activeUser._id);
  assert.ok(
    afterComplaints.finalScore < beforeComplaints.finalScore,
    'Three upheld complaints should lower the score',
  );
  assertValidScore(afterComplaints.finalScore);

  await trustService.recalculateTrust(activeUser._id, 'trust_test');
  const historyAfterChange = await TrustHistory.countDocuments({ userId: activeUser._id });
  assert.equal(historyAfterChange, 1, 'A changed score should create one history record');

  const recalculated = await trustService.computeTrust(activeUser._id);
  assert.equal(recalculated.finalScore, afterComplaints.finalScore);
  assertValidScore(recalculated.finalScore);
  await trustService.recalculateTrust(activeUser._id, 'trust_test');
  const historyAfterSameScore = await TrustHistory.countDocuments({ userId: activeUser._id });
  assert.equal(historyAfterSameScore, historyAfterChange, 'An unchanged score must not add history');

  console.log('Trust score checks passed:');
  console.log(`- New user score: ${newUserResult.finalScore}`);
  console.log(`- Score with completed Transactions: ${beforeComplaints.finalScore}`);
  console.log(`- Score after three upheld complaints: ${afterComplaints.finalScore}`);
  console.log(`- Score history records after unchanged recalculation: ${historyAfterSameScore}`);
}

async function main() {
  try {
    await runTrustTests();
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
  console.error('Trust score checks failed:', error);
  process.exitCode = 1;
});
