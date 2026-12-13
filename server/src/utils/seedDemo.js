require('dotenv').config();

const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Complaint = require('../models/Complaint');
const LoginLog = require('../models/LoginLog');
const Notification = require('../models/Notification');
const Review = require('../models/Review');
const Transaction = require('../models/Transaction');
const TrustHistory = require('../models/TrustHistory');
const User = require('../models/User');
const WalletTopUp = require('../models/WalletTopUp');
const featureService = require('../services/featureService');
const trustService = require('../services/trustService');

const dayMs = 24 * 60 * 60 * 1000;
const seedPassword = 'Demo12345';
const people = [
  { name: 'Ayesha Malik', age: 48, persona: 'regular' },
  { name: 'Bilal Ahmed', age: 72, persona: 'ato' },
  { name: 'Sana Tariq', age: 5, persona: 'scam' },
  { name: 'Hamza Ali', age: 15, persona: 'collusion' },
  { name: 'Hira Shah', age: 15, persona: 'collusion' },
  { name: 'Fatima Noor', age: 95, persona: 'regular' },
  { name: 'Usman Raza', age: 36, persona: 'regular' },
  { name: 'Mariam Khan', age: 120, persona: 'big' },
  { name: 'Danish Iqbal', age: 63, persona: 'night' },
  { name: 'Zainab Hussain', age: 28, persona: 'regular' },
  { name: 'Omar Farooq', age: 44, persona: 'regular' },
  { name: 'Noor Fatima', age: 8, persona: 'new' },
  { name: 'Ahmed Saeed', age: 81, persona: 'big' },
  { name: 'Sadia Javed', age: 31, persona: 'regular' },
  { name: 'Farhan Qureshi', age: 18, persona: 'night' },
  { name: 'Iqra Mahmood', age: 102, persona: 'regular' },
  { name: 'Taha Siddiqui', age: 55, persona: 'big' },
  { name: 'Laiba Aslam', age: 12, persona: 'new' },
  { name: 'Rehan Akhtar', age: 89, persona: 'regular' },
  { name: 'Mehwish Anwar', age: 24, persona: 'night' },
  { name: 'Saad Bashir', age: 110, persona: 'regular' },
  { name: 'Kiran Yousaf', age: 39, persona: 'regular' },
  { name: 'Shahzaib Malik', age: 67, persona: 'big' },
  { name: 'Nida Saleem', age: 14, persona: 'new' },
  { name: 'Waleed Akram', age: 52, persona: 'night' },
  { name: 'Amna Khalid', age: 97, persona: 'regular' },
  { name: 'Haroon Aziz', age: 21, persona: 'big' },
  { name: 'Zoya Imran', age: 76, persona: 'regular' },
];
const comments = [
  'Quick and clear payment, thank you.',
  'A smooth and respectful experience.',
  'Everything went as agreed.',
  'Very helpful and easy to communicate with.',
  'Payment was handled promptly.',
  'Good communication throughout.',
  'The transfer was simple and reliable.',
  'Friendly person and a fair experience.',
  'There was a little delay, but we sorted it out.',
  'Communication could have been clearer.',
];

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick(items) {
  return items[randomInt(0, items.length - 1)];
}

function backdate(daysAgo) {
  return new Date(Date.now() - daysAgo * dayMs - randomInt(0, 23) * 60 * 60 * 1000);
}

function emailFor(name) {
  return `${name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '')}@seed.test`;
}

async function cleanDemoData() {
  const demoUsers = await User.find({
    email: /@seed\.test$/i,
    role: { $ne: 'admin' },
  }).select('_id email').lean();
  const userIds = demoUsers.map((user) => user._id);
  const emails = demoUsers.map((user) => user.email);
  if (!userIds.length) {
    console.log('No demo users found to clean.');
    return 0;
  }

  const transactions = await Transaction.find({
    $or: [{ senderId: { $in: userIds } }, { receiverId: { $in: userIds } }],
  }).select('_id').lean();
  const transactionIds = transactions.map((transaction) => transaction._id);

  await Promise.all([
    Transaction.deleteMany({ _id: { $in: transactionIds } }),
    Review.deleteMany({
      $or: [
        { reviewerId: { $in: userIds } },
        { revieweeId: { $in: userIds } },
        { transactionId: { $in: transactionIds } },
      ],
    }),
    Complaint.deleteMany({
      $or: [
        { complainantId: { $in: userIds } },
        { againstUserId: { $in: userIds } },
        { transactionId: { $in: transactionIds } },
      ],
    }),
    TrustHistory.deleteMany({ userId: { $in: userIds } }),
    LoginLog.deleteMany({
      $or: [
        { userId: { $in: userIds } },
        { email: { $in: emails } },
      ],
    }),
    Notification.deleteMany({ userId: { $in: userIds } }),
    WalletTopUp.deleteMany({ userId: { $in: userIds } }),
    User.deleteMany({ _id: { $in: userIds }, role: { $ne: 'admin' } }),
  ]);
  return userIds.length;
}

async function buildDemoFeatures(sender, receiver, amount, moduleRisks, auth = {}) {
  const features = await featureService.buildFeatures({
    sender,
    receiver,
    amount,
    auth,
  });
  return { ...features, moduleRisks, source: 'rules' };
}

async function createCompleted(sender, receiver, amount, createdAt, description) {
  const senderBalance = sender.walletBalance;
  const receiverBalance = receiver.walletBalance;
  if (senderBalance - amount < 2000 || receiverBalance + amount > 40000) {
    throw new Error(`Demo transfer does not fit configured wallet bounds: ${sender.name} -> ${receiver.name}`);
  }
  sender.walletBalance -= amount;
  receiver.walletBalance += amount;
  return Transaction.create({
    senderId: sender._id,
    receiverId: receiver._id,
    amount,
    description,
    status: 'completed',
    decision: 'approve',
    riskScore: 0,
    reasons: [],
    features: {},
    createdAt,
    updatedAt: createdAt,
  });
}

async function createFlaggedTransaction({
  sender,
  receiver,
  amount,
  status,
  decision,
  riskScore,
  reasons,
  features,
  description,
}) {
  return Transaction.create({
    senderId: sender._id,
    receiverId: receiver._id,
    amount,
    description,
    status,
    decision,
    riskScore,
    reasons,
    features,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

async function createDemoUsers() {
  const passwordHash = await bcrypt.hash(seedPassword, 10);
  const docs = people.map((person, index) => ({
    name: person.name,
    email: emailFor(person.name),
    passwordHash,
    walletBalance: randomInt(22000, 26000),
    trustScore: 50,
    ...(index % 3 === 0 ? { phone: `+92300${String(index + 1).padStart(7, '0')}` } : {}),
  }));
  const users = await User.insertMany(docs);
  const byName = new Map(users.map((user) => [user.name, user]));
  const ages = new Map(people.map((person) => [person.name, person.age]));
  await Promise.all(users.map((user) => {
    const createdAt = backdate(ages.get(user.name));
    return User.collection.updateOne(
      { _id: user._id },
      { $set: { createdAt, updatedAt: createdAt } },
    );
  }));
  const updatedUsers = await User.find({ _id: { $in: users.map((user) => user._id) } });
  return new Map(updatedUsers.map((user) => [user.name, user]));
}

async function createBaseTransactions(byName) {
  const users = [...byName.values()];
  const reservedSenders = new Set([
    'Ayesha Malik',
    'Bilal Ahmed',
    'Sana Tariq',
    'Hamza Ali',
    'Hira Shah',
    'Fatima Noor',
    'Usman Raza',
    'Mariam Khan',
    'Danish Iqbal',
    'Zainab Hussain',
    'Omar Farooq',
    'Sadia Javed',
    'Rehan Akhtar',
    'Farhan Qureshi',
    'Taha Siddiqui',
    'Haroon Aziz',
    'Noor Fatima',
    'Laiba Aslam',
    'Nida Saleem',
  ]);
  const reservedReceivers = new Set([
    'Sana Tariq',
    'Hamza Ali',
    'Hira Shah',
    'Fatima Noor',
    'Noor Fatima',
    'Amna Khalid',
    'Zoya Imran',
    'Laiba Aslam',
    'Nida Saleem',
  ]);
  const senderOptions = users.filter((user) => !reservedSenders.has(user.name));
  const amounts = [100, 150, 250, 300, 500, 700, 900, 1200, 1800, 2500, 3500, 5000];
  const transactions = [];
  let attempts = 0;

  while (transactions.length < 200 && attempts < 30000) {
    attempts += 1;
    const sender = pick(senderOptions);
    const receiverOptions = users.filter((user) => (
      user._id.toString() !== sender._id.toString()
      && !reservedReceivers.has(user.name)
      && user.walletBalance < 39500
    ));
    if (!receiverOptions.length) continue;
    const receiver = pick(receiverOptions);
    const maxAmount = Math.min(5000, sender.walletBalance - 2000, 40000 - receiver.walletBalance);
    const validAmounts = amounts.filter((amount) => amount <= maxAmount);
    if (!validAmounts.length) continue;
    const amount = pick(validAmounts);
    transactions.push(await createCompleted(
      sender,
      receiver,
      amount,
      backdate(randomInt(0, 29)),
      pick([
        'Shared dinner payment',
        'Travel contribution',
        'Family expense',
        'Utility contribution',
        'Regular personal transfer',
        'Study materials contribution',
      ]),
    ));
  }

  if (transactions.length !== 200) {
    throw new Error(`Could only create ${transactions.length} of 200 regular Transactions.`);
  }
  return transactions;
}

async function createAtoStory(byName) {
  // ATO story: Bilal is the established Sender, then sees failed logins and a new device.
  const victim = byName.get('Bilal Ahmed');
  const oldReceiver = byName.get('Fatima Noor');
  const otherHistoryReceiver = byName.get('Amna Khalid');
  const historyAmounts = [100, 100, 500, 500, 900, 900];
  const history = [];
  for (let index = 0; index < historyAmounts.length; index += 1) {
    history.push(await createCompleted(
      victim,
      index === 0 ? oldReceiver : otherHistoryReceiver,
      historyAmounts[index],
      backdate(12 - index),
      'Regular personal payment history',
    ));
  }
  const deviceId = 'seed-ato-new-device';
  await LoginLog.insertMany([
    ...Array.from({ length: 6 }, (_, index) => ({
      userId: victim._id,
      email: victim.email,
      success: false,
      ip: `192.0.2.${20 + index}`,
      deviceId: `seed-ato-failed-${index + 1}`,
      createdAt: new Date(Date.now() - (index + 1) * 60 * 1000),
      updatedAt: new Date(Date.now() - (index + 1) * 60 * 1000),
    })),
    {
      userId: victim._id,
      email: victim.email,
      success: true,
      ip: '192.0.2.40',
      deviceId,
      isNewDevice: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ]);
  const transaction = await createFlaggedTransaction({
    sender: victim,
    receiver: oldReceiver,
    amount: 1970,
    status: 'on_hold',
    decision: 'hold',
    riskScore: 0.82,
    reasons: [
      'Payment made from a new device after 6 failed login attempts.',
      'The payment amount is unusually high compared with the Sender\'s history (z-score 4.5).',
    ],
    features: await buildDemoFeatures(
      victim,
      oldReceiver,
      1970,
      { ato: 0.82, scam_receiver: 0, collusion: 0 },
      { isNewDevice: true, iat: Math.floor(Date.now() / 1000) },
    ),
    description: 'Unusual payment activity requiring an Account Takeover review.',
  });
  return { victim, oldReceiver, history, transaction };
}

async function createScamStory(byName) {
  // Scam Receiver story: four distinct complainants report one new Receiver.
  const receiver = byName.get('Sana Tariq');
  const complainants = [
    byName.get('Ayesha Malik'),
    byName.get('Usman Raza'),
    byName.get('Mariam Khan'),
    byName.get('Danish Iqbal'),
  ];
  receiver.trustScore = 25;
  await receiver.save();
  const complaintTransactions = [];
  for (const [index, complainant] of complainants.entries()) {
    const transaction = await createCompleted(
      complainant,
      receiver,
      100 + index * 25,
      backdate(4 - index),
      'Completed payment before report',
    );
    complaintTransactions.push(transaction);
    await Complaint.create({
      complainantId: complainant._id,
      againstUserId: receiver._id,
      transactionId: transaction._id,
      reason: index === 1 ? 'promise_not_kept' : 'fraud_scam',
      description: `Demo report ${index + 1}: the agreed payment details were not followed.`,
      status: index < 3 ? 'resolved' : 'pending',
      createdAt: backdate(3 - index),
      updatedAt: backdate(3 - index),
    });
  }
  const blockedSender = byName.get('Rehan Akhtar');
  const scamHistoryReceiver = byName.get('Fatima Noor');
  const scamHistory = [];
  for (const amount of [50, 50, 500, 500, 950, 950]) {
    scamHistory.push(await createCompleted(
      blockedSender,
      scamHistoryReceiver,
      amount,
      backdate(10),
      'Earlier regular payment history',
    ));
  }
  const blocked = await createFlaggedTransaction({
    sender: blockedSender,
    receiver,
    amount: 1800,
    status: 'blocked',
    decision: 'block',
    riskScore: 0.9,
    reasons: [
      'The Receiver has 4 complaints and a low trust score (25).',
      'The Receiver account is only 5 days old.',
      'The amount is high compared with the Sender\'s history (z-score about 3.5).',
    ],
    features: await buildDemoFeatures(
      blockedSender,
      receiver,
      1800,
      { ato: 0, scam_receiver: 0.9, collusion: 0 },
    ),
    description: 'Payment blocked after Receiver complaint and trust checks.',
  });
  return {
    receiver,
    complainants,
    complaintTransactions,
    scamHistory,
    blockedSender,
    blocked,
  };
}

async function createCollusionStory(byName) {
  // Collusion story: new accounts exchange payments and post reciprocal 5-star Reviews.
  const sender = byName.get('Hamza Ali');
  const receiver = byName.get('Hira Shah');
  const pairTransactions = [];
  for (let index = 0; index < 9; index += 1) {
    const from = index % 2 === 0 ? sender : receiver;
    const to = index % 2 === 0 ? receiver : sender;
    pairTransactions.push(await createCompleted(
      from,
      to,
      100 + (index % 3) * 25,
      backdate(index + 1),
      'Small personal payment between the same two accounts',
    ));
  }
  const reciprocalReviews = await Review.insertMany([
    {
      transactionId: pairTransactions[0]._id,
      reviewerId: sender._id,
      revieweeId: receiver._id,
      rating: 5,
      comment: 'Very smooth payment.',
      weight: 0.5,
      isFlagged: true,
      flagReasons: ['Reciprocal 5-star reviews between the same two accounts'],
      createdAt: backdate(2),
      updatedAt: backdate(2),
    },
    {
      transactionId: pairTransactions[1]._id,
      reviewerId: receiver._id,
      revieweeId: sender._id,
      rating: 5,
      comment: 'Quick and helpful.',
      weight: 0,
      isFlagged: true,
      flagReasons: ['Reciprocal 5-star reviews between the same two accounts'],
      createdAt: backdate(2),
      updatedAt: backdate(2),
    },
  ]);

  const otherSenders = [
    byName.get('Zainab Hussain'),
    byName.get('Omar Farooq'),
    byName.get('Sadia Javed'),
  ];
  const otherSenderTransactions = [];
  for (const otherSender of otherSenders) {
    otherSenderTransactions.push(await createCompleted(
      otherSender,
      receiver,
      100,
      backdate(2),
      'Small community payment',
    ));
  }

  const held = await createFlaggedTransaction({
    sender,
    receiver,
    amount: 200,
    status: 'on_hold',
    decision: 'hold',
    riskScore: 0.7,
    reasons: [
      'Both accounts are less than 30 days old.',
      'These two accounts have exchanged 9 payments in 30 days with 1 reciprocal 5-star review.',
    ],
    features: await buildDemoFeatures(
      sender,
      receiver,
      200,
      { ato: 0, scam_receiver: 0, collusion: 0.7 },
    ),
    description: 'Repeated reciprocal activity held for Collusion review.',
  });
  return {
    sender,
    receiver,
    pairTransactions,
    otherSenderTransactions,
    reciprocalReviews,
    held,
  };
}

async function createExtraFlaggedTransactions(byName) {
  const completedHistory = [];
  const sender = byName.get('Farhan Qureshi');
  const receiver = byName.get('Noor Fatima');
  const senderToken = { isNewDevice: true, iat: Math.floor(Date.now() / 1000) };
  const first = await createFlaggedTransaction({
    sender,
    receiver,
    amount: 250,
    status: 'awaiting_verification',
    decision: 'otp',
    riskScore: 0.35,
    reasons: [
      'Payment made from a recently registered new device.',
      'This is the Sender\'s first payment to this Receiver.',
    ],
    features: await buildDemoFeatures(
      sender,
      receiver,
      250,
      { ato: 0.35, scam_receiver: 0, collusion: 0 },
      senderToken,
    ),
    description: 'Demo OTP verification queue item.',
  });
  const secondSender = byName.get('Taha Siddiqui');
  const secondReceiver = byName.get('Amna Khalid');
  const secondHistoryReceiver = byName.get('Fatima Noor');
  completedHistory.push(await createCompleted(
    secondSender,
    secondHistoryReceiver,
    500,
    backdate(8),
    'Normal payment history for the admin review scenario.',
  ));
  for (let index = 0; index < 5; index += 1) {
    completedHistory.push(await createCompleted(
      secondSender,
      secondHistoryReceiver,
      500,
      backdate(7 - index),
      'Normal payment history for the admin review scenario.',
    ));
  }
  const second = await createFlaggedTransaction({
    sender: secondSender,
    receiver: secondReceiver,
    amount: 2200,
    status: 'on_hold',
    decision: 'hold',
    riskScore: 0.65,
    reasons: [
      'Payment made from a recently registered new device.',
      'The payment amount is unusually high compared with the Sender\'s history.',
    ],
    features: await buildDemoFeatures(
      secondSender,
      secondReceiver,
      2200,
      { ato: 0.65, scam_receiver: 0, collusion: 0 },
      senderToken,
    ),
    description: 'Demo elevated-risk payment for admin review.',
  });
  const thirdSender = byName.get('Haroon Aziz');
  const thirdReceiver = byName.get('Zoya Imran');
  const thirdHistoryReceiver = byName.get('Fatima Noor');
  for (const amount of [50, 50, 500, 500, 950, 950]) {
    completedHistory.push(await createCompleted(
      thirdSender,
      thirdHistoryReceiver,
      amount,
      backdate(9),
      'Varied normal history for the admin verification scenario.',
    ));
  }
  completedHistory.push(await createCompleted(
    thirdSender,
    thirdReceiver,
    500,
    backdate(2),
    'Earlier payment to this established Receiver.',
  ));
  const third = await createFlaggedTransaction({
    sender: thirdSender,
    receiver: thirdReceiver,
    amount: 2000,
    status: 'awaiting_verification',
    decision: 'otp',
    riskScore: 0.45,
    reasons: [
      'Payment made from a recently registered new device.',
      'The payment amount is unusually high compared with the Sender\'s history.',
    ],
    features: await buildDemoFeatures(
      thirdSender,
      thirdReceiver,
      2000,
      { ato: 0.45, scam_receiver: 0, collusion: 0 },
      senderToken,
    ),
    description: 'Demo second OTP queue item.',
  });
  const rejected = [];
  for (const [index, name] of ['Sana Tariq', 'Waleed Akram'].entries()) {
    rejected.push(await Transaction.create({
      senderId: byName.get(name)._id,
      receiverId: byName.get(index === 0 ? 'Amna Khalid' : 'Iqra Mahmood')._id,
      amount: 150 + index * 100,
      description: 'Demo rejected payment with no money movement.',
      status: 'rejected',
      decision: 'block',
      riskScore: 0.9,
      reasons: ['Payment blocked after a high risk score was detected.'],
      features: await buildDemoFeatures(
        byName.get(name),
        byName.get(index === 0 ? 'Amna Khalid' : 'Iqra Mahmood'),
        150 + index * 100,
        { ato: 0, scam_receiver: 0, collusion: 0.9 },
      ),
      createdAt: backdate(1 + index),
      updatedAt: backdate(1 + index),
    }));
  }
  return {
    awaiting: [first, third],
    held: second,
    rejected,
    completedHistory,
  };
}

async function createReviews(completedTransactions, collusionReviewIds) {
  const collusionSet = new Set(collusionReviewIds.map((id) => id.toString()));
  const choices = completedTransactions.filter((transaction) => !collusionSet.has(transaction._id.toString()));
  const selected = choices.slice(0, 40);
  for (let index = 0; index < selected.length; index += 1) {
    const transaction = selected[index];
    const reverse = index % 3 === 0;
    await Review.create({
      transactionId: transaction._id,
      reviewerId: reverse ? transaction.receiverId : transaction.senderId,
      revieweeId: reverse ? transaction.senderId : transaction.receiverId,
      rating: index % 11 === 0 ? 2 : index % 7 === 0 ? 3 : index % 5 === 0 ? 4 : 5,
      comment: pick(comments),
      createdAt: transaction.createdAt,
      updatedAt: transaction.createdAt,
    });
  }
  return selected.length;
}

async function seedDemo() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set');
  await connectDB();
  await cleanDemoData();
  const byName = await createDemoUsers();
  const normalTransactions = await createBaseTransactions(byName);
  const ato = await createAtoStory(byName);
  const scam = await createScamStory(byName);
  const collusion = await createCollusionStory(byName);
  const extra = await createExtraFlaggedTransactions(byName);
  const completedTransactions = [
    ...normalTransactions,
    ...ato.history,
    ...scam.complaintTransactions,
    ...scam.scamHistory,
    ...collusion.pairTransactions,
    ...collusion.otherSenderTransactions,
    ...extra.completedHistory,
  ];
  const normalReviewCount = await createReviews(
    completedTransactions,
    collusion.reciprocalReviews.map((review) => review._id),
  );

  const ids = [...byName.values()].map((user) => user._id);
  await User.bulkWrite([...byName.values()].map((user) => ({
    updateOne: {
      filter: { _id: user._id },
      update: { $set: { walletBalance: user.walletBalance } },
    },
  })));
  const scamTrust = await trustService.recalculateMany(
    ids,
    'seed',
  );
  await Notification.insertMany([
    {
      userId: ato.victim._id,
      type: 'fraud_hold',
      title: 'Payment under review',
      message: 'Your payment is under review. No money has been moved.',
      transactionId: ato.transaction._id,
    },
    {
      userId: scam.blockedSender._id,
      type: 'fraud_block',
      title: 'Payment blocked for your safety',
      message: 'A payment was blocked for your safety. If this was not you, change your password.',
      transactionId: scam.blocked._id,
    },
  ]);

  const demoCount = await User.countDocuments({ _id: { $in: ids } });
  const transactionCount = await Transaction.countDocuments({
    $or: [{ senderId: { $in: ids } }, { receiverId: { $in: ids } }],
  });
  const reviewCount = await Review.countDocuments({
    $or: [{ reviewerId: { $in: ids } }, { revieweeId: { $in: ids } }],
  });
  const complaintCount = await Complaint.countDocuments({ againstUserId: { $in: ids } });
  console.log('Demo data created:');
  console.log(`- Users: ${demoCount}`);
  console.log(`- Transactions: ${transactionCount} (${completedTransactions.length} completed-history fixture, plus flagged stories)`);
  console.log(`- Reviews: ${reviewCount} (${normalReviewCount} regular reviews plus reciprocal Collusion reviews)`);
  console.log(`- Complaints: ${complaintCount}`);
  console.log(`- Trust score recalculation: ${scamTrust.succeeded}/${scamTrust.processed} users`);
  console.log('Demo logins (password for all: Demo12345):');
  console.log(`- Normal Sender: ${emailFor('Ayesha Malik')}`);
  console.log(`- Account Takeover (ATO) victim: ${emailFor('Bilal Ahmed')}`);
  console.log(`- Scam Receiver: ${emailFor('Sana Tariq')}`);
  console.log(`- Collusion account: ${emailFor('Hamza Ali')}`);
}

async function main() {
  try {
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set');
    if (process.argv.includes('--clean')) {
      await connectDB();
      const deleted = await cleanDemoData();
      console.log(`Removed demo data for ${deleted} seed users.`);
      return;
    }
    await seedDemo();
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('Demo seed operation failed:', error);
    process.exitCode = 1;
  });
}

module.exports = { cleanDemoData, seedDemo };
