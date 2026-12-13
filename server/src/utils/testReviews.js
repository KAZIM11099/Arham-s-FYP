require('dotenv').config();
process.env.AI_ENABLED = 'false';

const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const Review = require('../models/Review');
const Complaint = require('../models/Complaint');
const reviewService = require('../services/reviewService');
const complaintService = require('../services/complaintService');
const trustService = require('../services/trustService');

function createTemporaryDatabaseUri(uri) {
  const databaseUrl = new URL(uri);
  const baseName = databaseUrl.pathname.replace(/^\/+/, '').split('/')[0] || 'fyp_trust_platform';
  databaseUrl.pathname = `/${baseName}_reviews_${Date.now()}`;
  return databaseUrl.toString();
}

async function createUser(name, tag) {
  return User.create({
    name,
    email: `${tag}-${process.pid}@reviews.test`,
    passwordHash: 'test-password-hash',
  });
}

async function createTransaction(sender, receiver, status = 'completed') {
  return Transaction.create({
    senderId: sender._id,
    receiverId: receiver._id,
    amount: 25,
    description: 'Review and complaint test',
    status,
    decision: status === 'completed' ? 'approve' : undefined,
  });
}

async function createReview(reviewerId, transactionId, rating = 4, comment = '') {
  return reviewService.createReview({
    reviewerId,
    transactionId,
    rating,
    comment,
  });
}

async function expectStatus(action, statusCode) {
  await assert.rejects(action, (error) => error.statusCode === statusCode);
}

async function runReviewTests() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is not set');
  }

  await mongoose.connect(createTemporaryDatabaseUri(process.env.MONGO_URI));
  await Promise.all([Review.init(), Complaint.init()]);

  const [sender, receiver, stranger] = await Promise.all([
    createUser('Payment Sender', 'sender'),
    createUser('Payment Receiver', 'receiver'),
    createUser('Unrelated User', 'stranger'),
  ]);

  const pendingTransaction = await createTransaction(sender, receiver, 'pending');
  await expectStatus(
    () => createReview(sender._id, pendingTransaction._id),
    400,
  );
  const completedTransaction = await createTransaction(sender, receiver);
  await expectStatus(
    () => createReview(stranger._id, completedTransaction._id),
    403,
  );

  await createReview(sender._id, completedTransaction._id, 4, 'Good payment experience');
  await expectStatus(
    () => createReview(sender._id, completedTransaction._id, 4, 'Another comment'),
    409,
  );

  const burstUsers = await Promise.all([
    createUser('Burst Reviewer', 'burst-reviewer'),
    createUser('Burst Reviewee', 'burst-reviewee'),
  ]);
  for (let index = 0; index < 5; index += 1) {
    const transaction = await createTransaction(burstUsers[0], burstUsers[1]);
    await createReview(
      burstUsers[0]._id,
      transaction._id,
      3,
      `Burst review comment ${index + 1}`,
    );
  }
  const sixthBurstTransaction = await createTransaction(burstUsers[0], burstUsers[1]);
  await expectStatus(
    () => createReview(
      burstUsers[0]._id,
      sixthBurstTransaction._id,
      3,
      'A distinct sixth review comment',
    ),
    429,
  );

  const duplicateUsers = await Promise.all([
    createUser('Duplicate Reviewer', 'duplicate-reviewer'),
    createUser('Duplicate Reviewee', 'duplicate-reviewee'),
  ]);
  const firstTextTransaction = await createTransaction(duplicateUsers[0], duplicateUsers[1]);
  const secondTextTransaction = await createTransaction(duplicateUsers[0], duplicateUsers[1]);
  await createReview(
    duplicateUsers[0]._id,
    firstTextTransaction._id,
    4,
    'A helpful and friendly experience',
  );
  await expectStatus(
    () => createReview(
      duplicateUsers[0]._id,
      secondTextTransaction._id,
      4,
      '  A   HELPFUL and friendly experience  ',
    ),
    400,
  );

  const pairUsers = await Promise.all([
    createUser('Pair Sender', 'pair-sender'),
    createUser('Pair Receiver', 'pair-receiver'),
  ]);
  let secondPairReverseReview;
  let thirdPairReverseReview;
  for (let pair = 1; pair <= 3; pair += 1) {
    const forwardTransaction = await createTransaction(pairUsers[0], pairUsers[1]);
    const forward = await createReview(
      pairUsers[0]._id,
      forwardTransaction._id,
      5,
      `Forward pair review ${pair}`,
    );
    const reverseTransaction = await createTransaction(pairUsers[1], pairUsers[0]);
    const reverse = await createReview(
      pairUsers[1]._id,
      reverseTransaction._id,
      5,
      `Reverse pair review ${pair}`,
    );
    const [forwardRecord, reverseRecord] = await Promise.all([
      Review.findById(forward._id),
      Review.findById(reverse._id),
    ]);

    if (pair === 1) {
      assert.equal(forwardRecord.weight, 1, 'The first reciprocal pair keeps full weight');
      assert.equal(reverseRecord.weight, 1, 'The first reciprocal pair is not flagged');
    }
    if (pair === 2) {
      secondPairReverseReview = reverseRecord;
      assert.equal(reverseRecord.isFlagged, true);
      assert.equal(reverseRecord.weight, 0.5, 'The second reciprocal pair gets half weight');
    }
    if (pair === 3) {
      thirdPairReverseReview = reverseRecord;
      assert.equal(reverseRecord.isFlagged, true);
      assert.equal(reverseRecord.weight, 0, 'The third reciprocal pair gets zero weight');
    }
  }

  const publicReviews = await reviewService.getReceivedReviews(pairUsers[0]._id, 1, 50);
  assert.equal(publicReviews.items.length, 2, 'Public reviews exclude weight-zero reviews');
  assert.equal(publicReviews.summary.count, publicReviews.items.length);
  for (const review of publicReviews.items) {
    assert.equal(Object.hasOwn(review, 'isFlagged'), false);
    assert.equal(Object.hasOwn(review, 'weight'), false);
    assert.equal(Object.hasOwn(review, 'flagReasons'), false);
  }
  assert.equal(thirdPairReverseReview.weight, 0);
  assert.equal(secondPairReverseReview.weight, 0.5);

  const scoreUsers = await Promise.all([
    createUser('Review Author', 'score-reviewer'),
    createUser('Review Recipient', 'score-reviewee'),
  ]);
  const scoreTransaction = await createTransaction(scoreUsers[0], scoreUsers[1]);
  const initialRecipient = await User.findById(scoreUsers[1]._id);
  await createReview(scoreUsers[0]._id, scoreTransaction._id, 5, 'A very good experience');
  const updatedRecipient = await User.findById(scoreUsers[1]._id);
  assert.ok(
    updatedRecipient.trustScore > initialRecipient.trustScore,
    'The reviewee trust score should be recalculated after a Review',
  );

  const complaintUsers = await Promise.all([
    createUser('Complaint Sender', 'complaint-sender'),
    createUser('Complaint Target', 'complaint-target'),
    createUser('Complaint Activity Partner', 'complaint-partner'),
  ]);
  const complaintTransactions = await Promise.all(
    Array.from({ length: 12 }, () => createTransaction(complaintUsers[1], complaintUsers[2])),
  );
  await trustService.recalculateTrust(complaintUsers[1]._id, 'complaint_test_setup');
  const baselineScore = (await User.findById(complaintUsers[1]._id)).trustScore;

  const firstComplaintTransaction = await createTransaction(complaintUsers[0], complaintUsers[1]);
  const pendingComplaint = await complaintService.createComplaint({
    complainantId: complaintUsers[0]._id,
    transactionId: firstComplaintTransaction._id,
    reason: 'promise_not_kept',
    description: 'The other person did not keep their promise.',
  });
  const pendingScore = (await User.findById(complaintUsers[1]._id)).trustScore;
  assert.ok(pendingScore < baselineScore, 'A pending Complaint should lower the score slightly');

  const upheldComplaint = await Complaint.findById(pendingComplaint._id);
  upheldComplaint.status = 'resolved';
  await upheldComplaint.save();
  await trustService.recalculateTrust(complaintUsers[1]._id, 'complaint_resolved');
  const upheldScore = (await User.findById(complaintUsers[1]._id)).trustScore;
  assert.ok(upheldScore < pendingScore, 'An upheld Complaint should lower the score further');

  const secondComplaintTransaction = await createTransaction(complaintUsers[0], complaintUsers[1]);
  const dismissedComplaint = await complaintService.createComplaint({
    complainantId: complaintUsers[0]._id,
    transactionId: secondComplaintTransaction._id,
    reason: 'wrong_amount',
    description: 'The amount on this Transaction was incorrect.',
  });
  const secondPendingScore = (await User.findById(complaintUsers[1]._id)).trustScore;
  assert.ok(secondPendingScore < upheldScore);

  const rejectedComplaint = await Complaint.findById(dismissedComplaint._id);
  rejectedComplaint.status = 'rejected';
  await rejectedComplaint.save();
  await trustService.recalculateTrust(complaintUsers[1]._id, 'complaint_rejected');
  const dismissedScore = (await User.findById(complaintUsers[1]._id)).trustScore;
  assert.equal(dismissedScore, upheldScore, 'A dismissed Complaint should restore its score impact');

  console.log('Review and Complaint checks passed:');
  console.log('- Transaction status, participation, duplicate, burst and comment validation');
  console.log('- Reciprocal 5-star weights: 1, 0.5, 0');
  console.log(`- Public review count excludes weight-zero reviews: ${publicReviews.summary.count}`);
  console.log(`- Review recalculated trust score: ${updatedRecipient.trustScore}`);
  console.log(`- Complaint scores: ${baselineScore}, ${pendingScore}, ${upheldScore}, ${dismissedScore}`);
  console.log(`- Complaint activity Transactions created: ${complaintTransactions.length}`);
}

async function main() {
  try {
    await runReviewTests();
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
  console.error('Review and Complaint checks failed:', error);
  process.exitCode = 1;
});
