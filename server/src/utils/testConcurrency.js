require('dotenv').config();
process.env.AI_ENABLED = 'false';

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const transactionService = require('../services/transactionService');

function createTemporaryDatabaseUri(uri) {
  const databaseUrl = new URL(uri);
  const baseName = databaseUrl.pathname.replace(/^\/+/, '').split('/')[0] || 'fyp_trust_platform';
  databaseUrl.pathname = `/${baseName}_concurrency_${Date.now()}`;
  return databaseUrl.toString();
}

async function runConcurrencyTest() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is not set');
  }

  await mongoose.connect(createTemporaryDatabaseUri(process.env.MONGO_URI));
  const passwordHash = await bcrypt.hash('Concurrency123', 10);
  const sender = await User.create({
    name: 'Concurrency Sender',
    email: `sender-${process.pid}@concurrency.test`,
    passwordHash,
    walletBalance: 1000,
  });
  const receiver = await User.create({
    name: 'Concurrency Receiver',
    email: `receiver-${process.pid}@concurrency.test`,
    passwordHash,
    walletBalance: 1000,
  });

  const results = await Promise.allSettled(Array.from({ length: 5 }, () => (
    transactionService.createTransaction(sender, {
      receiverId: receiver.id,
      amount: 400,
      description: 'Concurrency check',
    })
  )));

  const [finalSender, finalReceiver] = await Promise.all([
    User.findById(sender._id),
    User.findById(receiver._id),
  ]);
  const succeeded = results.filter((result) => result.status === 'fulfilled').length;
  const summary = {
    senderBalance: finalSender.walletBalance,
    receiverBalance: finalReceiver.walletBalance,
    succeeded,
  };

  console.log(JSON.stringify(summary, null, 2));
  if (
    summary.senderBalance < 0
    || summary.senderBalance !== 1000 - succeeded * 400
    || summary.receiverBalance !== 1000 + succeeded * 400
    || succeeded > 2
  ) {
    throw new Error('Concurrency check failed: atomic wallet updates did not preserve balances');
  }
}

async function main() {
  try {
    await runConcurrencyTest();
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
  console.error('Concurrency test failed:', error);
  process.exitCode = 1;
});
